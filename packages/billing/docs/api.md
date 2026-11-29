# @cslug/billing: API

```ts
import { Billing, BillingProvider, BillingSyncCommand, BillingError, StripeClient, StripeWebhooks, Subscription,
  SubscriptionCreated, SubscriptionUpdated, SubscriptionCanceled, PaymentSucceeded, InvoicePaid, PaymentFailed,
  verifyStripeSignature, signStripePayload, subscribed, BillingFake, installBillingFake, stripeHeaders, stripeForm, emitChange, BILLING_MIGRATIONS, DEFAULT_API_VERSION,
  type Billable, type BillingConfig, type CheckoutOptions, type Customer, type Invoice, type SubscriptionRow,
  type SubscriptionItem, type SyncChange, type StripeObject } from '@cslug/billing'
```

| | |
|---|---|
| `BillingProvider` | Binds `Billing` and `StripeWebhooks`; migrations; the webhook route; `billing:sync` |
| `Billing` | `customer(b)`, `findCustomer(b)`, `checkout(b, options)` → 303, `checkoutSession(b, options)` → `{ id, url }`, `portal(b, { returnUrl })` → 303, `subscriptions(b)`, `subscription(b, name?)`, `subscribed(b, name?, { price? })`, `invoices(b, { limit? })`, `sync(b)`, `syncSubscription(id)`, `stripe` |
| `Subscription` | `active()`, `onTrial()`, `canceled()`, `onGracePeriod()`, `ended()`, `pastDue()`, `incomplete()`, `hasPrice(id)`, `hasProduct(id)`, fields; `toJSON()` |
| `StripeClient({ secret, apiVersion?, baseUrl? })` | `get(path, params?)`, `post(path, params?, { idempotencyKey? })`, `list(path, params?, max?)`, `request(...)` |
| `StripeWebhooks` | `handle(ctx)` (the route), `process(event)` |
| `verifyStripeSignature(header, body, secrets, { now?, tolerance? })`, `signStripePayload(body, secret, t?)` | `Stripe-Signature` |
| `stripeForm(params)` | Stripe's form encoding |
| Events | `SubscriptionCreated`, `SubscriptionUpdated` (`previousStatus`), `SubscriptionCanceled` (`endsAt`): `{ billableId, name, subscriptionId, status, priceId }`. `PaymentSucceeded` `{ billableId, sessionId, amount, metadata }`, `InvoicePaid` `{ billableId, invoiceId, subscriptionId, amount }`, `PaymentFailed` (+ `attempt`) |
| `subscribed(name?, { price?, redirect? })` | Middleware |
| `BillingFake`, `installBillingFake(app)` | `fakes: ['billing']` (docs/README.md) |
| `stripeHeaders(event, app?)` | Signed headers for a test webhook |
| `BillingConfig` | `{ stripe: { secret, webhookSecret, apiVersion?, baseUrl? }, webhookPath?, redirect?, billable?: { email?, name? } }` |
| `BillingError` | `billing.<stripe code>` / `billing.stripe_error` / `billing.unreachable` / `billing.not_configured`; `stripe: { type, code, param }` |
