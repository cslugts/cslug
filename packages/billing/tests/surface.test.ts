import { afterAll, describe, expect, test } from 'bun:test'
import { Money, ServiceProvider } from '@cslug/core'
import { type HttpContext, json, Router } from '@cslug/http'
import { testApp } from '@cslug/testing'
import { Billing, stripeHeaders, subscribed } from '../src'
import { fixtureApp } from './fixture/app'

const hasDb = !!process.env.DATABASE_URL
const ada = { id: 'user-ada', email: 'ada@example.com' }

/** Routes for the middleware and the fake; `x-user` stands in for @cslug/auth's signed-in user. */
class Routes extends ServiceProvider {
  boot() {
    this.app.resolve(Router).load(
      (r) => {
        r.get('/pro', () => json({ ok: true })).middleware(subscribed())
        r.get('/max', () => json({ ok: true })).middleware(
          subscribed('default', { price: 'price_max', redirect: '/pricing' }),
        )
        r.get('/subscribe/:price', (ctx: HttpContext) =>
          ctx.resolve(Billing).checkout(ada, {
            prices: [ctx.params.price as string],
            trialDays: 7,
            successUrl: 'https://example.test/welcome?session={CHECKOUT_SESSION_ID}',
            cancelUrl: 'https://example.test/pricing',
          }),
        )
        r.get('/portal', (ctx) => ctx.resolve(Billing).portal(ada, { returnUrl: 'https://example.test/settings' }))
      },
      {
        middleware: [
          async (ctx, next) => {
            if (ctx.request.header('x-user')) (ctx as unknown as { auth: unknown }).auth = { userOrNull: () => ada }
            return next()
          },
        ],
      },
    )
  }
}

describe.skipIf(!hasDb)('subscribed() and the billing fake', () => {
  let drop = async () => {}
  const t = testApp({
    async create() {
      const f = await fixtureApp([Routes])
      drop = f.drop
      return f.app
    },
    fakes: ['billing'],
  })
  afterAll(async () => {
    await drop()
  })
  const as = { 'x-user': '1' }

  test('subscribed(): 401 without a user; a redirect (web) or a 402 (JSON) without a subscription; through with one', async () => {
    await t.get('/pro').header('accept', 'application/json').assertStatus(401)
    await t
      .get('/pro')
      .headers({ ...as, accept: 'text/html' })
      .assertRedirect('/billing')
    await t
      .get('/pro')
      .headers({ ...as, accept: 'application/json' })
      .assertProblem(402, 'billing.subscription_required')
    await t.billing.subscribe(ada, { price: 'price_pro' })
    await t.get('/pro').headers(as).assertOk()
    await t
      .get('/max')
      .headers({ ...as, accept: 'text/html' })
      .assertRedirect('/pricing') // another price
  })

  test('the fake: checkout subscribes at once and goes to the success URL; the portal to the return URL', async () => {
    t.billing.assertNoCheckout()
    await t.get('/subscribe/price_pro').assertRedirect('https://example.test/welcome?session=cs_fake_1')
    t.billing.assertCheckout({ price: 'price_pro', billable: ada })
    expect(() => t.billing.assertCheckout({ price: 'price_other' })).toThrow('Expected a checkout for price_other')
    const sub = await t.resolve(Billing).subscription(ada)
    expect([sub?.status, sub?.onTrial(), sub?.hasPrice('price_pro')]).toEqual(['trialing', true, true])
    await t.get('/pro').headers(as).assertOk()

    await t.get('/portal').assertRedirect('https://example.test/settings')
    t.billing.assertPortal(ada)
    t.billing.setInvoices(ada, [{ total: Money.of(900n, 'USD'), number: 'F-1' }])
    expect((await t.resolve(Billing).invoices(ada))[0]).toMatchObject({ number: 'F-1', status: 'paid' })
  })

  test('the fake: subscription states for the helpers', async () => {
    const now = t.clock.now().getTime()
    await t.billing.subscribe(ada, { status: 'active', endsAt: new Date(now + 86_400_000) })
    const grace = await t.resolve(Billing).subscription(ada)
    expect([grace?.onGracePeriod(), grace?.active()]).toEqual([true, true])
    await t.billing.subscribe(ada, { name: 'seats', status: 'past_due' })
    expect(await t.resolve(Billing).subscribed(ada, 'seats')).toBe(false)
  })

  test('stripeHeaders() signs an event the webhook route accepts', async () => {
    const event = { id: 'evt_test_1', type: 'ping', data: { object: {} } }
    await t.post('/billing/webhook').headers(stripeHeaders(event)).json(event).assertOk().assertJson({ received: true })
    await t.post('/billing/webhook').headers(stripeHeaders(event)).json(event).assertJson({ duplicate: true })
  })
})
