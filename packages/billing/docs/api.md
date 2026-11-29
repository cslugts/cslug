# @cslug/billing: API

```ts
import { Billing, BillingProvider, BillingSyncCommand, BillingError, BillingUnsupportedError, BillingWebhooks,
  StripeDriver, StripeClient, fromStripeSubscription, OmiseDriver, OmiseClient, fromOmiseSchedule, omiseForm,
  verifyOmiseSignature, signOmisePayload, omiseHeaders, DEFAULT_OMISE_VERSION, Subscription,
  SubscriptionCreated, SubscriptionUpdated, SubscriptionCanceled, PaymentSucceeded, InvoicePaid, PaymentFailed,
  verifyStripeSignature, signStripePayload, subscribed, BillingFake, installBillingFake, stripeHeaders, stripeForm, emitChange, BILLING_MIGRATIONS, DEFAULT_API_VERSION,
  type Billable, type BillingConfig, type CheckoutOptions, type Customer, type Invoice, type SubscriptionRow,
  type SubscriptionItem, type SyncChange, type StripeObject, type BillingDriver, type BillingEvent,
  type BillingFeature, type RemoteSubscription, type RemoteCustomer, type OmisePlan, type SubscribeOptions,
  type OmiseObject } from '@cslug/billing'
```

| | |
|---|---|
| `BillingProvider` | Binds `Billing` and `BillingWebhooks`; migrations; the webhook route; `billing:sync` |
| `Billing` | `customer(b)`, `findCustomer(b)`, `checkout(b, options)` → 303, `checkoutSession(b, options)` → `{ id, url }`, `portal(b, { returnUrl })` → 303, `subscriptions(b)`, `subscription(b, name?)`, `subscribed(b, name?, { price? })`, `invoices(b, { limit? })`, `subscribe(b, { token?, plan, subscription?, trialDays? })`, `cancel(b, name?)`, `sync(b)`, `syncSubscription(id)`, `driver`, `supports(feature)`, `stripe` / `omise` (that driver only) |
| `Subscription` | `active()`, `onTrial()`, `canceled()`, `onGracePeriod()`, `ended()`, `pastDue()`, `incomplete()`, `hasPrice(id)`, `hasProduct(id)`, fields; `toJSON()` |
| `StripeClient({ secret, apiVersion?, baseUrl? })` | `get(path, params?)`, `post(path, params?, { idempotencyKey? })`, `list(path, params?, max?)`, `request(...)` |
| `BillingDriver` | `name`, `createCustomer(billableId, { email?, name? })`, `customer(providerId)`, `subscription(id)`, `subscriptions(customerId)`, `verifyWebhook(header, raw)`, `parseWebhook(raw)`, `translate(payload)`; optional `checkout(customer, options)`, `portal(customer, returnUrl)`, `invoices(customer, limit)`, `subscribe(customer, options)`, `cancel(subscriptionId)` |
| `BillingEvent` | `subscription` · `payment_succeeded` · `invoice_paid` · `payment_failed` · `customer_deleted` · `ignored` |
| `StripeDriver(config)` | The built-in driver; `stripe` (its client). `fromStripeSubscription(sub)` → `RemoteSubscription` |
| `OmiseDriver(config, now?)` | `omise` (its client), `plan(key)`. `fromOmiseSchedule(schedule, now)` → `RemoteSubscription` |
| `OmiseClient({ secret, apiVersion?, baseUrl? })` | `get`, `post`, `patch`, `delete`, `list(path, params?, max?)`, `request(...)`; `omiseForm(params)` |
| `verifyOmiseSignature(signature, timestamp, body, secrets, { now?, tolerance? })`, `signOmisePayload(body, secret, t?)` | `Omise-Signature` |
| `BillingWebhooks` | `handle(ctx)` (the route), `process(payload)` |
| `verifyStripeSignature(header, body, secrets, { now?, tolerance? })`, `signStripePayload(body, secret, t?)` | `Stripe-Signature` |
| `stripeForm(params)` | Stripe's form encoding |
| Events | `SubscriptionCreated`, `SubscriptionUpdated` (`previousStatus`), `SubscriptionCanceled` (`endsAt`): `{ billableId, name, subscriptionId, status, priceId }`. `PaymentSucceeded` `{ billableId, sessionId, amount, metadata }`, `InvoicePaid` `{ billableId, invoiceId, subscriptionId, amount }`, `PaymentFailed` (+ `attempt`) |
| `subscribed(name?, { price?, redirect? })` | Middleware |
| `BillingFake`, `installBillingFake(app)` | `fakes: ['billing']` (docs/README.md) |
| `stripeHeaders(event, app?)`, `omiseHeaders(event, app?)` | Signed headers for a test webhook |
| `BillingConfig` | `{ driver?: 'stripe' \| 'omise' \| BillingDriver, stripe: { secret, webhookSecret, apiVersion?, baseUrl? }, omise: { secret, webhookSecret, plans, apiVersion?, baseUrl? }, webhookPath?, redirect?, billable?: { email?, name? } }` |
| `BillingError` | `billing.<provider code>` / `billing.provider_error` / `billing.unreachable` / `billing.not_configured`; `provider: { type, code, param }` |
| `BillingUnsupportedError` | `billing.unsupported` (501): the driver lacks this feature; `driver`, `feature` |
