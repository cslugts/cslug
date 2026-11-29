import { Money } from '@cslug/core'
import type { BillingDriver, BillingEvent, RemoteCustomer, RemoteSubscription } from '../../driver'
import type { BillingConfig, CheckoutOptions, Customer, Invoice } from '../../types'
import { StripeClient, type StripeObject } from './client'
import { verifyStripeSignature } from './signature'

type StripeSubscription = StripeObject & {
  customer: string | { id: string }
  status: string
  metadata?: Record<string, string>
  trial_end?: number | null
  current_period_end?: number | null
  cancel_at_period_end?: boolean
  cancel_at?: number | null
  ended_at?: number | null
  items: {
    data: {
      id: string
      quantity?: number
      current_period_end?: number
      price: { id: string; product: string | { id: string } }
    }[]
  }
}

type StripeInvoice = StripeObject & {
  number: string | null
  status: string
  total: number
  currency: string
  created: number
  hosted_invoice_url: string | null
  invoice_pdf: string | null
  subscription?: string | { id: string } | null
  parent?: { subscription_details?: { subscription?: string | null } | null } | null
}

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } }

const date = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null)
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

/** A Stripe subscription in cslug's terms. */
export function fromStripeSubscription(sub: StripeSubscription): RemoteSubscription {
  const items = sub.items?.data ?? []
  const periodEnd = date(sub.current_period_end ?? items[0]?.current_period_end)
  return {
    id: sub.id,
    customerId: idOf(sub.customer) as string,
    name: sub.metadata?.cslug_subscription ?? 'default',
    status: sub.status,
    trialEndsAt: date(sub.trial_end),
    currentPeriodEnd: periodEnd,
    endsAt: date(sub.ended_at) ?? (sub.cancel_at_period_end ? periodEnd : date(sub.cancel_at)),
    items: items.map((i) => ({
      id: i.id,
      priceId: i.price.id,
      productId: idOf(i.price.product),
      quantity: i.quantity ?? null,
    })),
  }
}

/**
 * Stripe: Checkout and the Billing Portal (hosted pages), subscriptions, invoices, and webhooks signed with
 * `Stripe-Signature`. On `fetch`, no SDK.
 */
export class StripeDriver implements BillingDriver {
  readonly name = 'stripe'
  private client?: StripeClient

  constructor(private readonly config: () => NonNullable<BillingConfig['stripe']>) {}

  /** The Stripe client, for calls this package does not wrap. */
  get stripe(): StripeClient {
    this.client ??= new StripeClient(this.config())
    return this.client
  }

  async createCustomer(billableId: string, details: { email?: string; name?: string }): Promise<string> {
    // the same key for concurrent first checkouts: Stripe answers both with one customer
    const created = await this.stripe.post(
      '/v1/customers',
      { email: details.email, name: details.name, metadata: { cslug_billable: billableId } },
      { idempotencyKey: `cslug-customer-${billableId}` },
    )
    return created.id
  }

  async customer(providerId: string): Promise<RemoteCustomer | null> {
    const remote = await this.stripe.get<
      StripeObject & { deleted?: boolean; email?: string | null; metadata?: Record<string, string> }
    >(`/v1/customers/${providerId}`)
    if (remote.deleted) return null
    return { billableId: remote.metadata?.cslug_billable ?? null, email: remote.email ?? null }
  }

  async subscription(id: string): Promise<RemoteSubscription> {
    return fromStripeSubscription(await this.stripe.get<StripeSubscription>(`/v1/subscriptions/${id}`))
  }

  async subscriptions(customerId: string): Promise<RemoteSubscription[]> {
    const list = await this.stripe.list<StripeSubscription>('/v1/subscriptions', {
      customer: customerId,
      status: 'all',
    })
    return list.map(fromStripeSubscription)
  }

  async checkout(customer: Customer, options: CheckoutOptions): Promise<{ id: string; url: string }> {
    const mode = options.mode ?? 'subscription'
    const metadata = {
      ...options.metadata,
      cslug_billable: customer.billableId,
      ...(mode === 'subscription' ? { cslug_subscription: options.subscription ?? 'default' } : {}),
    }
    const session = await this.stripe.post<{ id: string; url: string }>('/v1/checkout/sessions', {
      mode,
      customer: customer.providerId,
      client_reference_id: customer.billableId,
      line_items: options.prices.map((p) =>
        typeof p === 'string' ? { price: p, quantity: 1 } : { quantity: 1, ...p },
      ),
      success_url: options.successUrl,
      cancel_url: options.cancelUrl,
      allow_promotion_codes: options.allowPromotionCodes,
      metadata,
      ...(mode === 'subscription'
        ? { subscription_data: { trial_period_days: options.trialDays, metadata } }
        : { payment_intent_data: { metadata } }),
      ...options.stripe,
    })
    return { id: session.id, url: session.url }
  }

  async portal(customer: Customer, returnUrl: string): Promise<string> {
    const session = await this.stripe.post<{ url: string }>('/v1/billing_portal/sessions', {
      customer: customer.providerId,
      return_url: returnUrl,
    })
    return session.url
  }

  async invoices(customer: Customer, limit: number): Promise<Invoice[]> {
    const list = await this.stripe.get<{ data: StripeInvoice[] }>('/v1/invoices', {
      customer: customer.providerId,
      limit,
    })
    return list.data.map((i) => ({
      id: i.id,
      number: i.number,
      status: i.status,
      total: Money.of(BigInt(i.total), i.currency.toUpperCase()),
      date: new Date(i.created * 1000),
      hostedUrl: i.hosted_invoice_url,
      pdfUrl: i.invoice_pdf,
      subscriptionId: idOf(i.subscription) ?? i.parent?.subscription_details?.subscription ?? null,
    }))
  }

  verifyWebhook(header: (name: string) => string | undefined, raw: string): boolean {
    const secret = this.config().webhookSecret
    const secrets = secret === undefined ? [] : Array.isArray(secret) ? secret : [secret]
    return verifyStripeSignature(header('stripe-signature'), raw, secrets)
  }

  parseWebhook(raw: string): { id: string; payload: unknown } {
    const event = JSON.parse(raw) as StripeEvent
    return { id: event.id, payload: event }
  }

  async translate(payload: unknown): Promise<BillingEvent> {
    const event = payload as StripeEvent
    const object = event.data?.object ?? {}
    if (SUBSCRIPTION_EVENTS.has(event.type)) return { kind: 'subscription', subscriptionId: String(object.id) }
    const customerId = idOf(object.customer)
    switch (event.type) {
      case 'checkout.session.completed': {
        const subscriptionId = idOf(object.subscription)
        if (object.mode === 'subscription' && subscriptionId) return { kind: 'subscription', subscriptionId }
        if (object.mode === 'payment' && object.payment_status === 'paid' && customerId)
          return {
            kind: 'payment_succeeded',
            customerId,
            sessionId: String(object.id),
            amount: Money.of(BigInt(Number(object.amount_total ?? 0)), currencyOf(object)),
            metadata: Object.fromEntries(
              Object.entries((object.metadata ?? {}) as Record<string, string>).filter(
                ([k]) => !k.startsWith('cslug_'),
              ),
            ),
          }
        return { kind: 'ignored' }
      }
      case 'invoice.paid':
      case 'invoice.payment_failed': {
        if (!customerId) return { kind: 'ignored' }
        const parent = object.parent as { subscription_details?: { subscription?: string } } | undefined
        const base = {
          customerId,
          invoiceId: String(object.id),
          subscriptionId: idOf(object.subscription) ?? parent?.subscription_details?.subscription ?? null,
        }
        if (event.type === 'invoice.paid')
          return {
            kind: 'invoice_paid',
            ...base,
            amount: Money.of(BigInt(Number(object.amount_paid ?? 0)), currencyOf(object)),
          }
        return {
          kind: 'payment_failed',
          ...base,
          amount: Money.of(BigInt(Number(object.amount_due ?? 0)), currencyOf(object)),
          attempt: Number(object.attempt_count ?? 1),
        }
      }
      case 'customer.deleted':
        return { kind: 'customer_deleted', customerId: String(object.id) }
      default:
        return { kind: 'ignored' }
    }
  }
}

const currencyOf = (object: Record<string, unknown>) => String(object.currency ?? 'usd').toUpperCase()
