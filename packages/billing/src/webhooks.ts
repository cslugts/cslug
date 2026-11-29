import { BadRequestError, Money } from '@cslug/core'
import { type HttpContext, json } from '@cslug/http'
import type { WebhookInbox } from '@cslug/webhook'
import type { Billing } from './billing'
import { InvoicePaid, PaymentFailed, PaymentSucceeded } from './events'
import { verifyStripeSignature } from './signature'
import type { BillingConfig } from './types'

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } }

const idOf = (v: unknown): string | null =>
  typeof v === 'string' ? v : v && typeof v === 'object' && 'id' in v ? String((v as { id: unknown }).id) : null

const SUBSCRIPTION_EVENTS = new Set([
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'customer.subscription.trial_will_end',
])

/**
 * Stripe's webhook endpoint: the signature (every `v1`, each configured secret), then the event once
 * (`WebhookInbox`, source `stripe`), processed in the inbox's transaction.
 */
export class StripeWebhooks {
  constructor(
    private readonly billing: Billing,
    private readonly inbox: () => WebhookInbox,
    private readonly config: () => BillingConfig,
  ) {}

  async handle(ctx: HttpContext): Promise<Response> {
    const raw = new TextDecoder().decode(await ctx.request.raw())
    const secret = this.config().stripe?.webhookSecret
    const secrets = secret === undefined ? [] : Array.isArray(secret) ? secret : [secret]
    if (!verifyStripeSignature(ctx.request.header('stripe-signature'), raw, secrets))
      throw new BadRequestError('billing.bad_signature', 'The Stripe-Signature header is missing or invalid.')
    const event = JSON.parse(raw) as StripeEvent
    const fresh = await this.inbox().receive('stripe', event.id, event, () => this.process(event))
    return json({ received: true, duplicate: !fresh })
  }

  /** Apply one event (also run by `cslug webhooks:replay stripe <event id>`). */
  async process(event: StripeEvent): Promise<void> {
    const object = event.data?.object ?? {}
    if (SUBSCRIPTION_EVENTS.has(event.type)) {
      await this.billing.syncSubscription(String(object.id))
      return
    }
    switch (event.type) {
      case 'checkout.session.completed':
        return this.checkoutCompleted(object)
      case 'invoice.paid':
      case 'invoice.payment_failed': {
        const billableId = await this.billing.billableOf(idOf(object.customer))
        if (!billableId) return
        const parent = object.parent as { subscription_details?: { subscription?: string } } | undefined
        const subscriptionId = idOf(object.subscription) ?? parent?.subscription_details?.subscription ?? null
        const currency = String(object.currency ?? 'usd').toUpperCase()
        if (event.type === 'invoice.paid')
          await InvoicePaid.emit({
            billableId,
            invoiceId: String(object.id),
            subscriptionId,
            amount: Money.of(BigInt(Number(object.amount_paid ?? 0)), currency),
          })
        else
          await PaymentFailed.emit({
            billableId,
            invoiceId: String(object.id),
            subscriptionId,
            amount: Money.of(BigInt(Number(object.amount_due ?? 0)), currency),
            attempt: Number(object.attempt_count ?? 1),
          })
        return
      }
      case 'customer.deleted':
        return this.billing.forgetCustomer(String(object.id))
      default:
      // stored in the inbox, nothing to do
    }
  }

  private async checkoutCompleted(session: Record<string, unknown>): Promise<void> {
    const customer = idOf(session.customer)
    const billableId = await this.billing.billableOf(customer)
    if (!billableId) return
    if (session.mode === 'subscription' && idOf(session.subscription))
      await this.billing.syncSubscription(idOf(session.subscription) as string)
    else if (session.mode === 'payment' && session.payment_status === 'paid')
      await PaymentSucceeded.emit({
        billableId,
        sessionId: String(session.id),
        amount: Money.of(BigInt(Number(session.amount_total ?? 0)), String(session.currency ?? 'usd').toUpperCase()),
        metadata: Object.fromEntries(
          Object.entries((session.metadata ?? {}) as Record<string, string>).filter(([k]) => !k.startsWith('cslug_')),
        ),
      })
  }
}
