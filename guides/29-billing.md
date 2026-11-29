# Billing

`@cslug/billing` sells subscriptions (and one-off purchases) with Stripe. Stripe's own pages take the payment:
**Checkout** to subscribe, the **customer portal** to change card or plan, cancel, and download invoices. Your app
never sees card data. Stripe tells the app what happened through webhooks, and the package keeps a copy of each
subscription in your database, so "is this user subscribed?" is a quick local query.

## Setup

```bash
cslug add billing       # bun add @cslug/billing @cslug/webhook; BillingProvider; config/billing.ts
cslug migrate           # cslug_billing_customers, _subscriptions, _subscription_items, cslug_webhook_inbox
```

```ts
// config/billing.ts
import { defineConfig } from '@cslug/core'

export default defineConfig({
  driver: 'stripe', // the default; see "Other payment providers" below
  stripe: {
    secret: process.env.STRIPE_SECRET,                // sk_test_… while developing
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET, // whsec_…
  },
  webhookPath: '/billing/webhook',
  redirect: '/pricing', // where subscribed() sends someone without a subscription
})
```

In the Stripe dashboard, in **test mode**:

1. **Product catalog → Add product**: "Pro", with a recurring price (say $12 a month). Copy the price id
   (`price_…`).
2. **Developers → API keys**: copy the secret key into `STRIPE_SECRET`.
3. **Settings → Billing → Customer portal**: choose what customers may do (cancel, switch plans, update their card)
   and save. The portal shows nothing until this is saved once.

### Webhooks while developing

Stripe cannot reach `localhost`, so the [Stripe CLI](https://docs.stripe.com/stripe-cli) forwards events to it:

```bash
stripe login
stripe listen --forward-to localhost:3000/billing/webhook
# > Ready! Your webhook signing secret is whsec_…   → STRIPE_WEBHOOK_SECRET
```

Keep it running next to `cslug dev`. In production, add an endpoint in **Developers → Webhooks** pointing to
`https://your-app/billing/webhook` with these events, and use its signing secret: `checkout.session.completed`,
`customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`,
`invoice.payment_failed`, `customer.deleted`.

## Subscribing

```ts
// app/controllers/billing-controller.ts
import { inject, NotFoundError } from '@cslug/core'
import { type HttpContext, route } from '@cslug/http'
import { Billing } from '@cslug/billing'

/** Your Stripe price ids, by the plan names used in URLs. */
const PLANS: Record<string, string> = {
  pro: 'price_pro_monthly',
}

@inject(Billing)
export class BillingController {
  constructor(private readonly billing: Billing) {}

  /** POST /billing/checkout/:plan → Stripe Checkout */
  async checkout({ auth, params }: HttpContext) {
    const price = PLANS[params.plan as string]
    if (!price) throw new NotFoundError('plan')
    return this.billing.checkout(auth.user(), {
      prices: [price],
      trialDays: 14,
      successUrl: route('dashboard', {}, { absolute: true }),
      cancelUrl: route('home', {}, { absolute: true }),
    })
  }

  /** POST /billing/portal → Stripe's customer portal */
  async portal({ auth }: HttpContext) {
    return this.billing.portal(auth.user(), { returnUrl: route('dashboard', {}, { absolute: true }) })
  }
}
```

```ts
// routes/web.ts
import { defineRoutes } from '@cslug/http'
import { auth } from '@cslug/auth'
import { BillingController } from '#app/controllers/billing-controller'

export default defineRoutes((r) => {
  r.group({ middleware: [auth()] }, (r) => {
    r.post('/billing/checkout/:plan', [BillingController, 'checkout']).name('billing.checkout')
    r.post('/billing/portal', [BillingController, 'portal']).name('billing.portal')
  })
})
```

A button in a form starts it (POST, so the CSRF token comes along):

```vue
<form method="post" :action="route('billing.checkout', { plan: 'pro' })">
  <input type="hidden" name="_token" :value="csrfToken" />
  <button>Start my 14-day trial</button>
</form>
```

The user pays on Stripe, and comes back to `successUrl`. A moment later (often before the page loads) the
`checkout.session.completed` and `customer.subscription.created` webhooks arrive and the subscription is in your
database. A success page that must show the new plan at once can call `await billing.sync(user)` first.

Try it with card `4242 4242 4242 4242`, any future date and any CVC. `4000 0000 0000 0341` attaches but fails
on the first renewal, to test past due.

### Several subscriptions, one-off payments

```ts
import { Billing } from '@cslug/billing'

await billing.checkout(user, { prices: [{ price: 'price_seat', quantity: 5 }], subscription: 'seats', successUrl, cancelUrl })
await billing.checkout(user, { mode: 'payment', prices: ['price_ebook'], metadata: { book: 'b-12' }, successUrl, cancelUrl })
```

`subscription` names it in your app (`default` otherwise). A payment emits `PaymentSucceeded` with its `metadata`
once Stripe confirms it: deliver the purchase there, not on the success page.

Anything else Checkout accepts goes in `stripe`: `{ stripe: { automatic_tax: { enabled: true }, locale: 'fr' } }`.

## Who is subscribed

```ts
import { Billing } from '@cslug/billing'

await billing.subscribed(user)                              // an active subscription named "default"
await billing.subscribed(user, 'default', { price: 'price_pro_monthly' })
const sub = await billing.subscription(user)                // or null
sub?.onTrial()        // trialing, until sub.trialEndsAt
sub?.onGracePeriod()  // cancelled, but paid until sub.endsAt: still active
sub?.pastDue()        // a renewal failed; Stripe retries (not active)
sub?.ended()
sub?.hasPrice('price_pro_monthly')
```

`active()` is true while `active` or `trialing` and not ended, including the rest of a cancelled period. A past-due
subscription is not active: show a "fix your card" notice that links to the portal.

### Routes for subscribers

```ts
import { defineRoutes } from '@cslug/http'
import { auth } from '@cslug/auth'
import { subscribed } from '@cslug/billing'
import { ReportController } from '#app/controllers/report-controller'

export default defineRoutes((r) => {
  r.group({ middleware: [auth(), subscribed()] }, (r) => {
    r.get('/reports', [ReportController, 'index']).name('reports')
  })
})
```

Without a subscription: a redirect to `billing.redirect` (or `subscribed('default', { redirect: '/upgrade' })`),
or a 402 `billing.subscription_required` for JSON clients. `subscribed('default', { price })` requires a plan.

### In views

Pass what the page needs as props:

```ts
import { Billing } from '@cslug/billing'
import { view } from '@cslug/vue'
import Dashboard from '#views/dashboard.vue'

const subscription = await billing.subscription(auth.user())
return view(Dashboard, { subscription: subscription?.toJSON() ?? null })
// { name, status, priceId, quantity, trialEndsAt, currentPeriodEnd, endsAt, active, onTrial, onGracePeriod }
```

## Reacting to billing events

```ts
// app/listeners/payment-failed-listener.ts
import { listener } from '@cslug/core'
import { PaymentFailed } from '@cslug/billing'

@listener(PaymentFailed, { queued: true })
export class PaymentFailedListener {
  async handle({ billableId, amount, attempt }: PaymentFailed['payload']) {
    // "your card was declined" mail, with a link to the portal
  }
}
```

| Event | When |
|---|---|
| `SubscriptionCreated` | After Checkout (or a subscription made in the dashboard for a customer of your app) |
| `SubscriptionUpdated` | Status, price or quantity changed (`previousStatus`): a trial converted, a renewal failed, a plan switched in the portal |
| `SubscriptionCanceled` | Cancelled, at the period end or at once (`endsAt`) |
| `PaymentSucceeded` | A one-off Checkout payment (`amount` as `Money`, your `metadata`) |
| `InvoicePaid` | Every paid invoice: the first payment and each renewal |
| `PaymentFailed` | A payment failed (`attempt`) |

They are emitted inside the webhook's transaction: a queued listener (`{ queued: true }`, guide 13) runs after it
commits, which is what you want for mail.

## How the webhook works

Stripe posts to `/billing/webhook`, which the provider registers (no session, no CSRF). The package checks the
`Stripe-Signature` header (several secrets allowed while you rotate: `webhookSecret: [new, old]`), records the
event once in the webhook inbox, and processes it. Stripe retries a delivery until it gets a 200, and a retry of
an event already processed does nothing. For a subscription event, the package reads the subscription from Stripe
again rather than trusting the event's copy: events can arrive out of order, and the latest state must win.

Missed events (the endpoint was down for days)? `cslug billing:sync` reads every customer's subscriptions again.
`cslug webhooks:replay stripe evt_…` (with `WebhookProvider` in your providers) runs one stored event again.

## Other payment providers

`Billing` talks to the payment provider through a **driver**, one per app (`driver` in `config/billing.ts`).
Stripe and Omise are built in. Providers differ: some have no hosted checkout or customer portal. Calling something the
configured driver cannot do throws `BillingUnsupportedError` (`billing.unsupported`, a 501), so ask first when a
page offers it:

```ts
import { Billing } from '@cslug/billing'

const canManage = billing.supports('portal') // show the "Manage billing" button only then
```

| | Stripe | Omise |
|---|---|---|
| `checkout()`, `checkoutSession()` (hosted checkout) | ✅ | ❌: `subscribe()` with an Omise.js token |
| `portal()` (customer portal) | ✅ | ❌: build the page; `cancel()` |
| `subscribe(user, { token, plan })` (on the server) | ❌: use `checkout()` | ✅ |
| `cancel(user, name?)` | ❌: the portal | ✅ at once (no "at the period end") |
| `invoices()` | ✅ | ❌: Omise has no invoices |
| Trials | ✅ | ✅ (`trialDays`) |
| One-off payments | ✅ `mode: 'payment'` | ❌: `billing.omise.post('/charges', …)` |
| Plan swaps, quantities, proration | in the portal | ❌ |
| The raw client | `billing.stripe` | `billing.omise` |

### Omise

[Omise](https://www.omise.co) takes payments in Thailand, Singapore, Malaysia and Japan. It has no hosted
checkout: the card form is yours, with Omise.js turning the card into a token in the browser (the card number never
reaches your server). A subscription is an Omise **charge schedule** on the customer's saved card.

```ts
// config/billing.ts
import { defineConfig } from '@cslug/core'

export default defineConfig({
  driver: 'omise',
  omise: {
    secret: process.env.OMISE_SECRET_KEY,            // skey_test_… while developing
    webhookSecret: process.env.OMISE_WEBHOOK_SECRET, // Dashboard → Webhooks; a list while rotating
    // Omise has no prices: your plans, by the key stored as the subscription's priceId
    plans: {
      pro: { amount: 99_000n, currency: 'THB', period: 'month', description: 'Pro' }, // ฿990.00 a month
      team: { amount: 2_900n, currency: 'SGD', period: 'month', every: 1 },
    },
  },
})
```

```ts
// app/controllers/omise-billing-controller.ts
import { inject } from '@cslug/core'
import { type HttpContext, redirect } from '@cslug/http'
import { Billing } from '@cslug/billing'

@inject(Billing)
export class OmiseBillingController {
  constructor(private readonly billing: Billing) {}

  /** POST /billing/subscribe/:plan, with the token Omise.js made */
  async subscribe({ auth, params, request }: HttpContext) {
    const token = String(await request.input('omiseToken'))
    await this.billing.subscribe(auth.user(), { token, plan: params.plan as string, trialDays: 14 })
    return redirect().route('dashboard')
  }

  /** POST /billing/cancel */
  async cancel({ auth }: HttpContext) {
    await this.billing.cancel(auth.user())
    return redirect().route('dashboard')
  }
}
```

The form loads Omise.js with your **public** key (`pkey_…`) and posts the token
([Omise.js docs](https://docs.omise.co/omise-js)):

```vue
<form ref="form" method="post" :action="route('billing.subscribe', { plan: 'pro' })">
  <input type="hidden" name="_token" :value="csrfToken" />
  <input type="hidden" name="omiseToken" />
  <button type="button" @click="pay">Start my 14-day trial</button>
</form>
<!-- <script src="https://cdn.omise.co/omise.js"></script>, then in the island:
  OmiseCard.configure({ publicKey: 'pkey_test_…' })
  OmiseCard.open({ amount: 99000, currency: 'THB', defaultPaymentMethod: 'credit_card',
    onCreateTokenSuccess: (token) => { form.omiseToken.value = token; form.submit() } }) -->
```

What `subscribe()` does: it saves the card on the Omise customer, charges the first period **now** (a declined card
throws `BillingError`, status 400, code from Omise such as `billing.insufficient_fund`, and nothing is scheduled),
then creates a schedule for the next charges. With `trialDays`, nothing is charged until the trial ends. Good to
know:

- Monthly schedules run on day 1–28: a subscription started on the 31st renews on the 28th.
- A schedule needs an end date: the package sets ten years ahead.
- Scheduled charges do not use 3-D Secure, so cards that require it for every payment cannot subscribe.
- A failed renewal emits `PaymentFailed`; Omise retries once a day, and after three days suspends the schedule:
  the subscription becomes `unpaid` (not active). The customer subscribes again with a new card.
- Omise schedules carry no metadata, so the subscription's name and plan are kept at the end of the charge
  description (`Pro [cslug:default:pro]`). Leave that tag alone if you edit a schedule in the dashboard.

Webhooks: in the Omise dashboard (**Webhooks**), set the endpoint to `https://your-app/billing/webhook` and copy the
secret into `OMISE_WEBHOOK_SECRET`. Omise needs HTTPS with a valid certificate, so use a tunnel while developing.
Each event's `Omise-Signature` is checked, then the event is **read from Omise again** before it is applied.
`schedule.*` events sync the subscription, `charge.create` / `charge.complete` of a subscription emit `InvoicePaid` or
`PaymentFailed`, and `customer.destroy` ends the customer's subscriptions. Omise does not promise to retry a failed
delivery: run `cslug billing:sync` on a schedule (guide 12) to catch up.

In tests, `omiseHeaders(event)` signs an event with the first `omise.webhookSecret`, and with `fakes: ['billing']`
`billing.subscribe(user, { plan })` and `cancel()` write the rows directly.

A provider of your own implements `BillingDriver` (packages/billing/docs) and goes in `driver`:

```ts
// config/billing.ts
import { defineConfig } from '@cslug/core'
import { MyProviderDriver } from '#app/billing/my-provider-driver'

export default defineConfig({ driver: new MyProviderDriver(process.env.MY_PROVIDER_SECRET) })
```

## Invoices

```ts
import { Billing } from '@cslug/billing'

const invoices = await billing.invoices(user) // from Stripe, newest first
// [{ id, number, status, total: Money, date, hostedUrl, pdfUrl, subscriptionId }]
```

`hostedUrl` is Stripe's invoice page, `pdfUrl` the PDF. The portal lists them too.

## Testing

```ts
import { test } from 'bun:test'
import { testApp } from '@cslug/testing'
import { UserFactory } from '#database/factories/user-factory'

const t = testApp({ fakes: ['billing'] })

test('a subscriber sees the reports', async () => {
  const user = await UserFactory.create()
  await t.get('/reports').actingAs(user).assertRedirect('/pricing')
  await t.billing.subscribe(user, { price: 'price_pro_monthly' })
  await t.get('/reports').actingAs(user).assertOk()
})

test('the plan button starts a checkout', async () => {
  const user = await UserFactory.create()
  await t.post('/billing/checkout/pro').actingAs(user).form({}).assertRedirect()
  t.billing.assertCheckout({ price: 'price_pro_monthly', billable: user })
})
```

With the fake, Stripe is never called. `checkout()` records the checkout, subscribes the user at once (as the
webhook would, `trialing` when `trialDays` is set) and redirects to `successUrl`; `portal()` redirects to
`returnUrl`. `subscribe(user, { name, price, status, trialEndsAt, endsAt, quantity })` sets any state;
`setInvoices(user, [...])` sets what `invoices()` returns. `assertCheckout()`, `assertNoCheckout()`,
`assertPortal()`.

To test your own handling of a webhook, post a signed event (with `billing.stripe.webhookSecret` in the test config):

```ts
import { stripeHeaders } from '@cslug/billing'

await t.post('/billing/webhook').headers(stripeHeaders(event)).json(event).assertOk()
```

## Going live

1. Activate the Stripe account; switch the dashboard out of test mode and create the products and prices again
   (test and live ids differ).
2. Set the live `STRIPE_SECRET`, add the production webhook endpoint (the events above) and set its
   `STRIPE_WEBHOOK_SECRET`.
3. Configure the live customer portal.
4. Check `/_inspector` is not your only log: the webhook inbox (`cslug_webhook_inbox`) keeps every event received.

## Reference

```ts
import { Billing, BillingProvider, BillingFake, BillingError, BillingUnsupportedError, Subscription, subscribed,
  stripeHeaders, omiseHeaders, type BillingDriver, type OmisePlan, type SubscribeOptions,
  SubscriptionCreated, SubscriptionUpdated, SubscriptionCanceled, PaymentSucceeded, InvoicePaid, PaymentFailed,
  type Billable, type BillingConfig, type CheckoutOptions, type Invoice } from '@cslug/billing'
```

| | |
|---|---|
| `BillingProvider` | `Billing`, the webhook route, the migrations, `billing:sync` |
| `Billing` | `checkout(user, options)`, `checkoutSession()`, `portal(user, { returnUrl })`, `subscription(user, name?)`, `subscriptions(user)`, `subscribed(user, name?, { price? })`, `invoices(user)`, `customer(user)`, `sync(user)`, `subscribe(user, { token, plan, subscription?, trialDays? })`, `cancel(user, name?)`, `supports(feature)`, `driver`, `stripe` / `omise` (that driver only) |
| `Subscription` | `active()`, `onTrial()`, `onGracePeriod()`, `canceled()`, `pastDue()`, `incomplete()`, `ended()`, `hasPrice()`, `hasProduct()`, `toJSON()` |
| `subscribed(name?, { price?, redirect? })` | Middleware, after `auth()` |
| Events | `SubscriptionCreated`, `SubscriptionUpdated`, `SubscriptionCanceled`, `PaymentSucceeded`, `InvoicePaid`, `PaymentFailed` |
| `BillingFake` | `fakes: ['billing']`: `subscribe()`, `setInvoices()`, `assertCheckout()`, `assertNoCheckout()`, `assertPortal()` |
| `stripeHeaders(event)`, `omiseHeaders(event)` | Sign a Stripe or Omise event for a test |
| `BillingError` | The provider's errors: 400 (card, request) or 502 |
| `BillingUnsupportedError` | `billing.unsupported` (501): the driver cannot do this |
| `BillingDriver` | A payment provider: see packages/billing/docs |

Package docs: [packages/billing/docs](../packages/billing/docs/README.md). Decision: D15 in `docs/decisions.md`.
