import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { EventBus, Money } from '@cslug/core'
import { Database, sql } from '@cslug/database'
import { testApp } from '@cslug/testing'
import {
  Billing,
  InvoicePaid,
  PaymentFailed,
  PaymentSucceeded,
  SubscriptionCanceled,
  SubscriptionCreated,
  SubscriptionUpdated,
  signStripePayload,
} from '../src'
import { fixtureApp, WEBHOOK_SECRET } from './fixture/app'
import { StripeMock } from './fixture/stripe-mock'

const hasDb = !!process.env.DATABASE_URL

describe.skipIf(!hasDb)('billing with Stripe (mocked)', () => {
  let drop = async () => {}
  const t = testApp({
    async create() {
      const f = await fixtureApp()
      drop = f.drop
      return f.app
    },
  })
  afterAll(async () => {
    await drop()
  })

  let stripe: StripeMock
  beforeEach(() => {
    stripe = new StripeMock().install()
  })
  afterEach(() => stripe.uninstall())

  const billing = () => t.resolve(Billing)
  const ada = { id: 'user-ada', email: 'ada@example.com', name: 'Ada' }
  let n = 0
  const event = (type: string, object: Record<string, unknown>) => ({
    id: `evt_${++n}_${Date.now()}`,
    type,
    data: { object },
  })
  const send = (body: unknown, secret = WEBHOOK_SECRET) => {
    const raw = JSON.stringify(body)
    return t
      .post('/billing/webhook')
      .headers({ 'stripe-signature': signStripePayload(raw, secret) })
      .json(body)
  }
  const seen = () => {
    const names: string[] = []
    const bus = t.resolve(EventBus)
    for (const e of [
      SubscriptionCreated,
      SubscriptionUpdated,
      SubscriptionCanceled,
      PaymentSucceeded,
      InvoicePaid,
      PaymentFailed,
    ])
      bus.on(e as typeof SubscriptionCreated, () => {
        names.push(e.eventName)
      })
    return names
  }

  test('the Stripe customer is created once per billable, with its email, name and cslug_billable', async () => {
    const [a, b] = await Promise.all([billing().customer(ada), billing().customer(ada)])
    expect(a.providerId).toBe(b.providerId)
    expect(stripe.customers.size).toBe(1)
    expect([...stripe.customers.values()][0]).toMatchObject({
      email: 'ada@example.com',
      metadata: { cslug_billable: 'user-ada' },
    })
    expect((await billing().customer(ada)).providerId).toBe(a.providerId)
    expect(stripe.calls.filter((c) => c.path === '/v1/customers')).toHaveLength(2) // the race; then the table answers
  })

  test('checkout: a 303 to Stripe Checkout with the customer, prices, trial and names in metadata', async () => {
    const res = await billing().checkout(ada, {
      prices: ['price_pro', { price: 'price_seat', quantity: 3 }],
      trialDays: 14,
      subscription: 'team',
      allowPromotionCodes: true,
      successUrl: 'https://example.test/billing/done?session={CHECKOUT_SESSION_ID}',
      cancelUrl: 'https://example.test/pricing',
    })
    const response = res.toResponse({ request: { header: () => undefined, method: 'GET' }, session: {} } as never)
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toStartWith('https://checkout.stripe.test/cs_')
    const p = stripe.sessions[0]?.params as URLSearchParams
    expect(Object.fromEntries(p)).toMatchObject({
      mode: 'subscription',
      customer: [...stripe.customers.keys()][0],
      client_reference_id: 'user-ada',
      'line_items[0][price]': 'price_pro',
      'line_items[0][quantity]': '1',
      'line_items[1][price]': 'price_seat',
      'line_items[1][quantity]': '3',
      'subscription_data[trial_period_days]': '14',
      'subscription_data[metadata][cslug_subscription]': 'team',
      'subscription_data[metadata][cslug_billable]': 'user-ada',
      allow_promotion_codes: 'true',
      success_url: 'https://example.test/billing/done?session={CHECKOUT_SESSION_ID}',
    })
    await billing().portal(ada, { returnUrl: 'https://example.test/settings' })
    expect(Object.fromEntries(stripe.sessions[1]?.params as URLSearchParams)).toMatchObject({
      return_url: 'https://example.test/settings',
    })
  })

  test('webhooks: a bad or missing signature is a 400; a valid event is processed once', async () => {
    const names = seen()
    const customer = await billing().customer(ada)
    const sub = stripe.subscription(customer.providerId, {
      status: 'trialing',
      trial_end: Math.floor(Date.now() / 1000) + 14 * 86400,
    })
    const created = event('customer.subscription.created', sub)
    await send(created, 'whsec_wrong').assertStatus(400)
    await t.post('/billing/webhook').json(created).assertStatus(400)
    await send(created).assertOk().assertJson({ received: true, duplicate: false })
    await send(created).assertOk().assertJson({ duplicate: true }) // Stripe retried: nothing happens again
    await send(event('customer.subscription.updated', sub), 'whsec_old').assertOk() // the previous secret still works
    expect(names).toEqual(['billing.subscription_created'])

    const s = await billing().subscription(ada)
    expect(s?.status).toBe('trialing')
    expect(s?.onTrial()).toBe(true)
    expect(s?.active()).toBe(true)
    expect(s?.hasPrice('price_pro')).toBe(true)
    expect(s?.hasProduct('prod_pro')).toBe(true)
    expect(await billing().subscribed(ada)).toBe(true)
    expect(await billing().subscribed(ada, 'default', { price: 'price_other' })).toBe(false)
    expect(await billing().subscribed(ada, 'team')).toBe(false)
  })

  test('events out of order: the subscription is read from Stripe, so the latest state wins', async () => {
    const names = seen()
    const customer = await billing().customer(ada)
    const sub = stripe.subscription(customer.providerId, { status: 'active' })
    const stale = event('customer.subscription.updated', { ...sub, status: 'incomplete' }) // an old copy, delivered late
    await send(event('customer.subscription.created', sub)).assertOk()
    await send(stale).assertOk()
    expect((await billing().subscription(ada))?.status).toBe('active')

    // a renewal fails: past due (not active), then the plan is swapped in the portal
    stripe.subscriptions.set(sub.id, { ...sub, status: 'past_due' })
    await send(event('customer.subscription.updated', sub)).assertOk()
    const due = await billing().subscription(ada)
    expect([due?.pastDue(), due?.active()]).toEqual([true, false])
    stripe.subscription(customer.providerId, { id: sub.id, status: 'active', price: 'price_max' })
    await send(event('customer.subscription.updated', sub)).assertOk()
    expect((await billing().subscription(ada))?.priceId).toBe('price_max')
    expect(names).toEqual([
      'billing.subscription_created',
      'billing.subscription_updated',
      'billing.subscription_updated',
    ])
  })

  test('cancelled at the period end: a grace period, still active, then ended', async () => {
    const names = seen()
    const customer = await billing().customer(ada)
    const end = Math.floor(t.clock.now().getTime() / 1000) + 10 * 86400
    const sub = stripe.subscription(customer.providerId, {
      status: 'active',
      cancel_at_period_end: true,
      period_end: end,
    })
    await send(event('customer.subscription.updated', sub)).assertOk()
    let s = await billing().subscription(ada)
    expect([s?.canceled(), s?.onGracePeriod(), s?.active(), s?.ended()]).toEqual([true, true, true, false])
    expect(s?.endsAt?.getTime()).toBe(end * 1000)
    expect(names).toEqual(['billing.subscription_created'])

    t.clock.advance('11d')
    s = await billing().subscription(ada)
    expect([s?.onGracePeriod(), s?.active(), s?.ended()]).toEqual([false, false, true])

    // a second change of an already-cancelled subscription is not a second cancellation
    stripe.subscriptions.set(sub.id, { ...sub, status: 'canceled', ended_at: end })
    await send(event('customer.subscription.deleted', sub)).assertOk()
    expect(names).toEqual(['billing.subscription_created', 'billing.subscription_updated'])
  })

  test('an active subscription cancelled later emits SubscriptionCanceled with its end', async () => {
    const ends: (Date | null)[] = []
    t.resolve(EventBus).on(SubscriptionCanceled, (p) => {
      ends.push(p.endsAt)
    })
    const customer = await billing().customer(ada)
    const sub = stripe.subscription(customer.providerId)
    await send(event('customer.subscription.created', sub)).assertOk()
    stripe.subscriptions.set(sub.id, { ...sub, cancel_at_period_end: true })
    await send(event('customer.subscription.updated', sub)).assertOk()
    expect(ends).toHaveLength(1)
  })

  test('checkout.session.completed: a subscription is synced; a one-off payment emits PaymentSucceeded', async () => {
    const payments: { amount: Money; metadata: Record<string, string> }[] = []
    t.resolve(EventBus).on(PaymentSucceeded, (p) => {
      payments.push(p)
    })
    const customer = await billing().customer(ada)
    const sub = stripe.subscription(customer.providerId, { name: 'team' })
    await send(
      event('checkout.session.completed', {
        id: 'cs_1',
        mode: 'subscription',
        customer: customer.providerId,
        subscription: sub.id,
      }),
    ).assertOk()
    expect((await billing().subscription(ada, 'team'))?.active()).toBe(true)

    await send(
      event('checkout.session.completed', {
        id: 'cs_2',
        mode: 'payment',
        payment_status: 'paid',
        customer: customer.providerId,
        amount_total: 1990,
        currency: 'eur',
        metadata: { cslug_billable: 'user-ada', order: 'o-7' },
      }),
    ).assertOk()
    expect(payments).toHaveLength(1)
    expect(payments[0]?.amount.equals(Money.of(1990n, 'EUR'))).toBe(true)
    expect(payments[0]?.metadata).toEqual({ order: 'o-7' })
  })

  test('invoices: paid and failed events, and the list from Stripe as Money', async () => {
    const names = seen()
    const customer = await billing().customer(ada)
    await send(
      event('invoice.paid', {
        id: 'in_1',
        customer: customer.providerId,
        amount_paid: 900,
        currency: 'usd',
        parent: { subscription_details: { subscription: 'sub_x' } },
      }),
    ).assertOk()
    await send(
      event('invoice.payment_failed', {
        id: 'in_2',
        customer: customer.providerId,
        amount_due: 900,
        currency: 'usd',
        attempt_count: 2,
      }),
    ).assertOk()
    expect(names).toEqual(['billing.invoice_paid', 'billing.payment_failed'])

    stripe.invoices.push({
      id: 'in_1',
      customer: customer.providerId,
      number: 'A-1',
      status: 'paid',
      total: 900,
      currency: 'usd',
      created: 1_700_000_000,
      hosted_invoice_url: 'https://inv',
      invoice_pdf: 'https://pdf',
    })
    const [invoice] = await billing().invoices(ada)
    expect(invoice).toMatchObject({
      id: 'in_1',
      number: 'A-1',
      status: 'paid',
      hostedUrl: 'https://inv',
      pdfUrl: 'https://pdf',
    })
    expect(invoice?.total.equals(Money.of(900n, 'USD'))).toBe(true)
    expect(await billing().invoices({ id: 'nobody' })).toEqual([])
  })

  test('a subscription of a customer this app did not create is ignored; customer.deleted ends the subscriptions', async () => {
    stripe.customers.set('cus_foreign', { id: 'cus_foreign', metadata: {} })
    const foreign = stripe.subscription('cus_foreign')
    await send(event('customer.subscription.created', foreign)).assertOk()
    expect(await t.resolve(Database).value(sql`select count(*)::int from cslug_billing_subscriptions`)).toBe(0)

    const names = seen()
    const customer = await billing().customer(ada)
    await send(event('customer.subscription.created', stripe.subscription(customer.providerId))).assertOk()
    await send(event('customer.deleted', { id: customer.providerId })).assertOk()
    expect(await billing().subscription(ada)).toBeNull()
    expect(await billing().findCustomer(ada)).toBeNull()
    expect(names).toEqual(['billing.subscription_created', 'billing.subscription_canceled'])
  })

  test('sync() reads every subscription of the customer from Stripe (after missed webhooks)', async () => {
    const customer = await billing().customer(ada)
    stripe.subscription(customer.providerId, { name: 'default' })
    stripe.subscription(customer.providerId, { name: 'seats', price: 'price_seat', quantity: 5 })
    expect(await billing().sync(ada)).toHaveLength(2)
    expect((await billing().subscription(ada, 'seats'))?.quantity).toBe(5)
    expect((await billing().subscriptions(ada)).map((s) => s.name).sort()).toEqual(['default', 'seats'])
  })
})
