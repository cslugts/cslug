import { Event, type Money } from '@cslug/core'

type SubscriptionPayload = {
  billableId: string
  /** The subscription's name in the app (`default`, unless checkout gave another). */
  name: string
  /** The Stripe subscription id (`sub_…`). */
  subscriptionId: string
  status: string
  priceId: string | null
}

/** A subscription appeared (after Checkout, or created in the Stripe dashboard for a known customer). */
export class SubscriptionCreated extends Event<SubscriptionPayload>('billing.subscription_created') {}

/** Its status, price or quantity changed (renewal failed → `past_due`, plan swapped in the portal…). */
export class SubscriptionUpdated extends Event<SubscriptionPayload & { previousStatus: string }>(
  'billing.subscription_updated',
) {}

/** It was cancelled: `endsAt` is when access stops (the period end, or now). */
export class SubscriptionCanceled extends Event<SubscriptionPayload & { endsAt: Date | null }>(
  'billing.subscription_canceled',
) {}

/** A one-off Checkout payment (`mode: 'payment'`) succeeded. */
export class PaymentSucceeded extends Event<{
  billableId: string
  sessionId: string
  amount: Money
  metadata: Record<string, string>
}>('billing.payment_succeeded') {}

/** An invoice was paid (each renewal, the first payment). */
export class InvoicePaid extends Event<{
  billableId: string
  invoiceId: string
  subscriptionId: string | null
  amount: Money
}>('billing.invoice_paid') {}

/** A payment failed (a renewal declined); Stripe retries per your settings and the subscription goes `past_due`. */
export class PaymentFailed extends Event<{
  billableId: string
  invoiceId: string
  subscriptionId: string | null
  amount: Money
  attempt: number
}>('billing.payment_failed') {}
