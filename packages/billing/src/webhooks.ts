import { BadRequestError } from '@cslug/core'
import { type HttpContext, json } from '@cslug/http'
import type { WebhookInbox } from '@cslug/webhook'
import type { Billing } from './billing'
import { InvoicePaid, PaymentFailed, PaymentSucceeded } from './events'

/**
 * The provider's webhook endpoint: the driver checks the signature, then the event is processed once
 * (`WebhookInbox`, source = the driver's name), in the inbox's transaction.
 */
export class BillingWebhooks {
  constructor(
    private readonly billing: Billing,
    private readonly inbox: () => WebhookInbox,
  ) {}

  async handle(ctx: HttpContext): Promise<Response> {
    const driver = this.billing.driver
    const raw = new TextDecoder().decode(await ctx.request.raw())
    if (!driver.verifyWebhook((name) => ctx.request.header(name), raw))
      throw new BadRequestError('billing.bad_signature', `The ${driver.name} webhook signature is missing or invalid.`)
    const { id, payload } = driver.parseWebhook(raw)
    const fresh = await this.inbox().receive(driver.name, id, payload, () => this.process(payload))
    return json({ received: true, duplicate: !fresh })
  }

  /** Apply one stored event (also run by `cslug webhooks:replay <driver> <event id>`). */
  async process(payload: unknown): Promise<void> {
    const event = await this.billing.driver.translate(payload)
    switch (event.kind) {
      case 'subscription':
        await this.billing.syncSubscription(event.subscriptionId)
        return
      case 'customer_deleted':
        return this.billing.forgetCustomer(event.customerId)
      case 'ignored':
        return
    }
    const billableId = await this.billing.billableOf(event.customerId)
    if (!billableId) return
    switch (event.kind) {
      case 'payment_succeeded':
        await PaymentSucceeded.emit({
          billableId,
          sessionId: event.sessionId,
          amount: event.amount,
          metadata: event.metadata,
        })
        return
      case 'invoice_paid':
        await InvoicePaid.emit({
          billableId,
          invoiceId: event.invoiceId,
          subscriptionId: event.subscriptionId,
          amount: event.amount,
        })
        return
      case 'payment_failed':
        await PaymentFailed.emit({
          billableId,
          invoiceId: event.invoiceId,
          subscriptionId: event.subscriptionId,
          amount: event.amount,
          attempt: event.attempt,
        })
        return
    }
  }
}
