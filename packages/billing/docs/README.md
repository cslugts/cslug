# @cslug/billing

## Setup

`BillingProvider` (after `DatabaseProvider` and `HttpProvider`) and `config/billing.ts`:

```ts
import { defineConfig } from '@cslug/core'

export default defineConfig({
  stripe: {
    secret: process.env.STRIPE_SECRET,                 // sk_test_… in development
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,  // whsec_…; a list while rotating
  },
  webhookPath: '/billing/webhook',                     // false: no route (handle BillingWebhooks yourself)
})
```

`driver` picks the payment provider: `'stripe'` (the default), or a `BillingDriver` of your own (see
[Drivers](#drivers)). One per app.

`cslug migrate` creates `cslug_billing_customers`, `cslug_billing_subscriptions`,
`cslug_billing_subscription_items` and the webhook inbox (`cslug_webhook_inbox`) if it is not there yet. Each
customer row records its `provider` (the driver's name), and every query is scoped to the configured one.

## Drivers

`Billing` talks to the provider through a `BillingDriver` (`billing.driver`). What every provider must do:
create and read back a customer, read one subscription or a customer's subscriptions (as `RemoteSubscription`,
with Stripe's status names), and check, parse and translate webhooks (`verifyWebhook`, `parseWebhook`,
`translate` → a `BillingEvent`). What a provider may lack: `checkout`, `portal`, `invoices`. Calling one the
driver lacks throws `BillingUnsupportedError` (`billing.unsupported`, 501, with `driver` and `feature`);
`billing.supports('portal')` asks first.

| | Stripe |
|---|---|
| Hosted checkout (`checkout()`, `checkoutSession()`) | ✅ Checkout |
| Customer portal (`portal()`) | ✅ Billing Portal |
| `invoices()` | ✅ |
| One-off payments (`mode: 'payment'`) | ✅ |
| Raw client (`billing.stripe`) | ✅ |

## Customers

A billable is anything with an `id` (stored as text, like other packages' `user_id`). Its provider customer is
created on first use by `customer(billable)`, with `email` and `name` read from the billable (field names in
`billable`) and `metadata.cslug_billable` = the id. Two first checkouts at once use the same idempotency key, so
Stripe makes one customer.

## Checkout and the portal

`checkout(billable, { prices, mode?, successUrl, cancelUrl, subscription?, trialDays?, allowPromotionCodes?,
metadata?, stripe? })` creates a Checkout Session and answers a 303 to it. `checkoutSession()` returns
`{ id, url }` instead (an API client redirects itself). `subscription` names the subscription in the app
(`default`); it is in `subscription_data.metadata.cslug_subscription`. `stripe` passes any other Checkout Session
parameter (`automatic_tax`, `locale`, `customer_update`…).

`portal(billable, { returnUrl })` sends the user to Stripe's customer portal (card, plan, cancellation, invoices),
as configured in the Stripe dashboard.

## Webhooks

`POST /billing/webhook` (outside sessions and CSRF):

With the Stripe driver:

1. `Stripe-Signature`: HMAC-SHA256 of `t.body`, any `v1` against any secret in `stripe.webhookSecret`, `t` within
   5 minutes. Otherwise 400 `billing.bad_signature`.
2. `WebhookInbox.receive('stripe', event.id, …)` (the source is the driver's name): a redelivered event does nothing (200, `duplicate: true`).
   `cslug webhooks:replay stripe evt_…` (with `WebhookProvider` listed) runs one again.
3. In the inbox's transaction:

| Event | What happens |
|---|---|
| `customer.subscription.*` | The subscription is **read from Stripe** and stored with its items (events can arrive out of order); `SubscriptionCreated`, `SubscriptionUpdated` or `SubscriptionCanceled` |
| `checkout.session.completed` | Subscription mode: the subscription is synced. Payment mode, paid: `PaymentSucceeded` |
| `invoice.paid`, `invoice.payment_failed` | `InvoicePaid`, `PaymentFailed` |
| `customer.deleted` | Active subscriptions get `SubscriptionCanceled`; the customer and its rows are removed |
| anything else | Stored in the inbox, ignored |

Only customers made by this app (with `cslug_billable`) are followed; others are ignored.

In the Stripe dashboard (Developers → Webhooks), send at least: `checkout.session.completed`,
`customer.subscription.created`, `.updated`, `.deleted`, `invoice.paid`, `invoice.payment_failed`,
`customer.deleted`.

## Subscriptions

`subscription(billable, name = 'default')` is the current subscription with that name (else the latest),
`subscriptions(billable)` all of them, newest first. A `Subscription`:

| | |
|---|---|
| `active()` | `active` or `trialing`, and not ended: includes the rest of a cancelled period |
| `onTrial()` | `trialing` and before `trialEndsAt` |
| `canceled()` | Cancelled, at once or at the period end |
| `onGracePeriod()` | Cancelled, but the paid period has not ended |
| `ended()` | `canceled` / `incomplete_expired`, or past `endsAt` |
| `pastDue()`, `incomplete()` | A renewal failed; the first payment did not complete |
| `hasPrice(id)`, `hasProduct(id)` | One of its items |
| `status`, `priceId`, `quantity`, `trialEndsAt`, `currentPeriodEnd`, `endsAt`, `providerId`, `items` | As synced |

Times are compared with the app's `Clock`. `subscribed(billable, name?, { price? })` is `active()` (and the price).

`sync(billable)` reads every subscription of the customer from Stripe; `cslug billing:sync [billableId]` does it
for one billable or every customer.

## Invoices

`invoices(billable, { limit? })` lists them from Stripe: `{ id, number, status, total: Money, date, hostedUrl,
pdfUrl, subscriptionId }`. They are not stored.

## Anything else

`billing.stripe` is the client (Stripe driver only; otherwise `billing.unsupported`): `billing.stripe.post('/v1/refunds', { payment_intent: id })`,
`billing.stripe.get(...)`, `billing.stripe.list(...)`. Errors are `BillingError`: 400 for card and request errors
(the provider's `type`, `code`, `param` kept in `error.provider`), 502 (`billing.provider_error`) when Stripe fails,
`billing.unreachable` when it cannot be reached.

## Middleware

`subscribed(name = 'default', { price?, redirect? })`, after `auth()`: 401 without a user (`ctx.auth`), then
`billing.subscribed()`; otherwise a redirect to `redirect` / `billing.redirect` / `/billing`, or 402
`billing.subscription_required` when the request wants JSON.

## Testing

`fakes: ['billing']` swaps `Billing` for `BillingFake`: customers get `cus_fake_<id>`; `subscribe(billable,
{ name, price, product, quantity, status, trialEndsAt, endsAt, currentPeriodEnd })` writes the rows;
`checkoutSession()` records the checkout and, in subscription mode, subscribes with the first price (`trialing`
with `trialDays`), then answers `successUrl` (with `{CHECKOUT_SESSION_ID}` filled in); `portal()` answers
`returnUrl`; `invoices()` returns `setInvoices()`; `sync()` does nothing. `checkouts`, `portals`,
`assertCheckout({ price?, billable?, mode? })`, `assertNoCheckout()`, `assertPortal(billable?)`. `billing.stripe`
is not faked.

`stripeHeaders(event)` signs `JSON.stringify(event)` with the first `billing.stripe.webhookSecret`, for a test that
posts it to the webhook route.
