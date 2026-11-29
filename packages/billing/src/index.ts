/**
 * @cslug/billing: subscriptions and payments through a payment provider (a driver; Stripe built in). Checkout and
 * the customer portal are the provider's hosted pages; subscriptions are kept in sync from its webhooks (exactly
 * once, through @cslug/webhook's inbox).
 */

export {
  BILLING_MIGRATIONS,
  Billing,
  emitChange,
  type SyncChange,
} from './billing'
export type { BillingDriver, BillingEvent, BillingFeature, RemoteCustomer, RemoteSubscription } from './driver'
export { DEFAULT_OMISE_VERSION, OmiseClient, type OmiseObject, omiseForm } from './drivers/omise/client'
export { fromOmiseSchedule, OmiseDriver } from './drivers/omise/driver'
export { signOmisePayload, verifyOmiseSignature } from './drivers/omise/signature'
export { DEFAULT_API_VERSION, StripeClient, type StripeObject, stripeForm } from './drivers/stripe/client'
export { fromStripeSubscription, StripeDriver } from './drivers/stripe/driver'
export { signStripePayload, verifyStripeSignature } from './drivers/stripe/signature'
export { BillingError, BillingUnsupportedError } from './errors'
export {
  InvoicePaid,
  PaymentFailed,
  PaymentSucceeded,
  SubscriptionCanceled,
  SubscriptionCreated,
  SubscriptionUpdated,
} from './events'
export { BillingFake, type FakeSubscription, installBillingFake, omiseHeaders, stripeHeaders } from './fake'
export { subscribed } from './middleware'
export { BillingProvider, BillingSyncCommand } from './provider'
export { Subscription, type SubscriptionItem, type SubscriptionRow } from './subscription'
export type {
  Billable,
  BillingConfig,
  CheckoutOptions,
  Customer,
  Invoice,
  OmisePlan,
  SubscribeOptions,
} from './types'
export { BillingWebhooks } from './webhooks'
