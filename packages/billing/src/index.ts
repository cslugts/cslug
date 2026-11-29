/**
 * @cslug/billing: subscriptions and payments with Stripe. Checkout and the customer portal are Stripe's hosted
 * pages; subscriptions are kept in sync from Stripe's webhooks (exactly once, through @cslug/webhook's inbox).
 */

export {
  BILLING_MIGRATIONS,
  Billing,
  type CheckoutOptions,
  type Customer,
  emitChange,
  type SyncChange,
} from './billing'
export { BillingError } from './errors'
export {
  InvoicePaid,
  PaymentFailed,
  PaymentSucceeded,
  SubscriptionCanceled,
  SubscriptionCreated,
  SubscriptionUpdated,
} from './events'
export { BillingFake, type FakeSubscription, installBillingFake, stripeHeaders } from './fake'
export { subscribed } from './middleware'
export { BillingProvider, BillingSyncCommand } from './provider'
export { signStripePayload, verifyStripeSignature } from './signature'
export { DEFAULT_API_VERSION, StripeClient, type StripeObject, stripeForm } from './stripe'
export { Subscription, type SubscriptionItem, type SubscriptionRow } from './subscription'
export type { Billable, BillingConfig, Invoice } from './types'
export { StripeWebhooks } from './webhooks'
