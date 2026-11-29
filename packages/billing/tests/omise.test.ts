import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { Clock, EventBus } from '@cslug/core'
import { testApp } from '@cslug/testing'
import {
  Billing,
  BillingError,
  fromOmiseSchedule,
  InvoicePaid,
  OmiseClient,
  omiseForm,
  omiseHeaders,
  PaymentFailed,
  SubscriptionCanceled,
  SubscriptionCreated,
  SubscriptionUpdated,
  signOmisePayload,
  verifyOmiseSignature,
} from '../src'
import { fixtureApp } from './fixture/app'
import { DECLINED, INVALID, OmiseMock } from './fixture/omise-mock'

const hasDb = !!process.env.DATABASE_URL
const SECRET = Buffer.from('omise-webhook-secret').toString('base64')
const OLD_SECRET = Buffer.from('omise-old-secret').toString('base64')
const realFetch = globalThis.fetch

describe('Omise, without a database', () => {
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  test('omiseForm: nested objects as a[b], arrays as a[], null and undefined left out', () => {
    const form = omiseForm({
      every: 1,
      on: { days_of_month: [15] },
      charge: { customer: 'cust_1', amount: '9900', description: null },
      skipped: undefined,
    })
    expect([...form]).toEqual([
      ['every', '1'],
      ['on[days_of_month][]', '15'],
      ['charge[customer]', 'cust_1'],
      ['charge[amount]', '9900'],
    ])
  })

  test('OmiseClient: Basic auth with the secret key, a pinned version, errors mapped', async () => {
    const seen: Request[] = []
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const req = new Request(input, init)
      seen.push(req)
      if (req.url.endsWith('/missing'))
        return Response.json(
          { object: 'error', code: 'not_found', message: 'customer x was not found' },
          { status: 404 },
        )
      if (req.url.endsWith('/down')) return new Response('oops', { status: 500 })
      return Response.json({ object: 'customer', id: 'cust_1' })
    }) as typeof fetch
    const omise = new OmiseClient({ secret: 'skey_test_1', baseUrl: 'https://omise.test' })
    await omise.patch('/customers/cust_1', { card: 'tokn_1' })
    const [patch] = seen as [Request]
    expect(patch.method).toBe('PATCH')
    expect(patch.headers.get('authorization')).toBe(`Basic ${btoa('skey_test_1:')}`)
    expect(patch.headers.get('omise-version')).toBe('2019-05-29')
    expect(await patch.text()).toBe('card=tokn_1')
    expect(await omise.get('/missing').catch((e) => e)).toMatchObject({
      code: 'billing.not_found',
      status: 400,
      provider: { code: 'not_found' },
    })
    expect(await omise.get('/down').catch((e) => e)).toMatchObject({ code: 'billing.provider_error', status: 502 })
    expect(() => new OmiseClient({}).get('/x')).toThrow('OMISE_SECRET_KEY')
  })

  test('Omise-Signature: hex HMAC of "timestamp.body" with the base64-decoded secret; two while rotating', () => {
    const body = '{"id":"evnt_1"}'
    const h = signOmisePayload(body, SECRET)
    const verify = (sig: string | undefined, ts: string | undefined, raw = body, secrets = [SECRET]) =>
      verifyOmiseSignature(sig, ts, raw, secrets)
    expect(verify(h['omise-signature'], h['omise-signature-timestamp'])).toBe(true)
    const old = signOmisePayload(body, OLD_SECRET, Number(h['omise-signature-timestamp']))
    expect(verify(`${old['omise-signature']},${h['omise-signature']}`, h['omise-signature-timestamp'])).toBe(true)
    expect(verify(h['omise-signature'], h['omise-signature-timestamp'], `${body} `)).toBe(false)
    expect(verify(h['omise-signature'], h['omise-signature-timestamp'], body, [OLD_SECRET])).toBe(false)
    const stale = signOmisePayload(body, SECRET, Math.floor(Date.now() / 1000) - 600)
    expect(verify(stale['omise-signature'], stale['omise-signature-timestamp'])).toBe(false)
    expect(verify(undefined, h['omise-signature-timestamp'])).toBe(false)
    expect(verify(h['omise-signature'], undefined)).toBe(false)
    expect(verify(h['omise-signature'], h['omise-signature-timestamp'], body, [])).toBe(false)
  })

  test('fromOmiseSchedule: statuses, the name and plan from the charge description, trials', () => {
    const now = new Date('2027-03-10T12:00:00Z')
    const base = {
      id: 'schd_1',
      start_on: '2027-04-10',
      end_on: '2037-04-10',
      next_occurrences_on: ['2027-04-10'],
      charge: { id: 'rchg_1', customer: 'cust_1', description: 'Pro [cslug:seats:pro]' },
    }
    const map = (o: Record<string, unknown>) => fromOmiseSchedule({ ...base, ...o } as never, now)
    expect(map({ status: 'active' })).toMatchObject({
      customerId: 'cust_1',
      name: 'seats',
      status: 'active',
      trialEndsAt: null,
      currentPeriodEnd: new Date('2027-04-10T00:00:00Z'),
      endsAt: null,
      items: [{ id: 'rchg_1', priceId: 'pro', quantity: 1 }],
    })
    expect(map({ status: 'running' }).status).toBe('active')
    const trial = map({ status: 'active', charge: { ...base.charge, description: 'Pro [cslug:default:pro:trial]' } })
    expect([trial.status, trial.trialEndsAt]).toEqual(['trialing', new Date('2027-04-10T00:00:00Z')])
    expect(map({ status: 'expiring' })).toMatchObject({ status: 'active', endsAt: new Date('2037-04-10T00:00:00Z') })
    expect(map({ status: 'suspended' }).status).toBe('unpaid')
    expect(map({ status: 'paused' }).status).toBe('paused')
    expect(map({ status: 'deleted', ended_at: '2027-03-09T00:00:00Z' })).toMatchObject({
      status: 'canceled',
      endsAt: new Date('2027-03-09T00:00:00Z'),
    })
    expect(map({ status: 'expired', ended_at: null }).endsAt).toEqual(new Date('2037-04-10T00:00:00Z'))
    expect(map({ status: 'active', charge: { ...base.charge, description: 'made in the dashboard' } })).toMatchObject({
      name: 'default',
      items: [],
    })
  })
})

describe.skipIf(!hasDb)('billing with Omise (mocked)', () => {
  let drop = async () => {}
  const t = testApp({
    async create() {
      const f = await fixtureApp([], {
        driver: 'omise',
        omise: {
          secret: 'skey_test_x',
          webhookSecret: [SECRET, OLD_SECRET],
          baseUrl: 'https://omise.test',
          plans: {
            pro: { amount: 99_000n, currency: 'THB', period: 'month', description: 'Pro' },
            weekly: { amount: 5_000, currency: 'SGD', period: 'week', every: 2 },
          },
        },
      })
      drop = f.drop
      return f.app
    },
  })
  afterAll(async () => {
    await drop()
  })

  let omise: OmiseMock
  beforeEach(() => {
    t.clock.travelTo('2027-01-31T09:00:00Z')
    omise = new OmiseMock(() => t.resolve(Clock).now()).install()
  })
  afterEach(() => omise.uninstall())

  const billing = () => t.resolve(Billing)
  let n = 0
  const user = () => ({ id: `user-${++n}`, email: `u${n}@example.com`, name: 'Somchai' })
  const send = (event: unknown, headers = omiseHeaders(event)) =>
    t.post('/billing/webhook').headers(headers).json(event)
  const seen = () => {
    const names: string[] = []
    const bus = t.resolve(EventBus)
    for (const e of [SubscriptionCreated, SubscriptionUpdated, SubscriptionCanceled, InvoicePaid, PaymentFailed])
      bus.on(e as typeof SubscriptionCreated, () => {
        names.push(e.eventName)
      })
    return names
  }

  test('subscribe: saves the card, charges the first month now, schedules the next on a day ≤ 28', async () => {
    const names = seen()
    const ada = user()
    const sub = await billing().subscribe(ada, { token: 'tokn_test_ok', plan: 'pro' })
    expect([sub.status, sub.name, sub.priceId, sub.active()]).toEqual(['active', 'default', 'pro', true])
    expect(names).toEqual(['billing.subscription_created'])

    const customer = [...omise.customers.values()][0]
    expect(customer).toMatchObject({ email: ada.email, card: 'tokn_test_ok', metadata: { cslug_billable: ada.id } })
    expect(omise.charges).toHaveLength(1)
    expect(omise.charges[0]).toMatchObject({
      amount: 99000,
      currency: 'thb',
      metadata: { cslug_billable: ada.id, cslug_plan: 'pro' },
    })
    const schedule = omise.calls.find((c) => c.path === '/schedules')?.params as URLSearchParams
    expect(Object.fromEntries(schedule)).toMatchObject({
      every: '1',
      period: 'month',
      'on[days_of_month][]': '28', // from Jan 31: Feb has no 31st, and Omise allows 1–28
      start_date: '2027-02-28',
      end_date: '2037-02-28',
      'charge[amount]': '99000',
      'charge[currency]': 'THB',
      'charge[description]': 'Pro [cslug:default:pro]',
    })
    expect(omise.calls[0]?.auth).toBe(`Basic ${btoa('skey_test_x:')}`)
    expect(await billing().subscribed(ada)).toBe(true)
  })

  test('subscribe: a declined card throws and schedules nothing; a bad token or plan throws too', async () => {
    const bob = user()
    const declined = await billing()
      .subscribe(bob, { token: DECLINED, plan: 'pro' })
      .catch((e) => e)
    expect(declined).toBeInstanceOf(BillingError)
    expect(declined).toMatchObject({ code: 'billing.insufficient_fund', status: 400 })
    expect(omise.schedules.size).toBe(0)
    expect(await billing().subscribed(bob)).toBe(false)
    await expect(billing().subscribe(bob, { token: INVALID, plan: 'pro' })).rejects.toMatchObject({
      code: 'billing.invalid_card',
    })
    await expect(billing().subscribe(bob, { plan: 'gold' })).rejects.toMatchObject({ code: 'billing.unknown_plan' })
  })

  test('subscribe with a trial: no charge now, trialing until the first charge; weekly plans run on a weekday', async () => {
    const sub = await billing().subscribe(user(), { token: 'tokn_test_ok', plan: 'weekly', trialDays: 14 })
    expect(omise.charges).toHaveLength(0)
    expect([sub.status, sub.onTrial(), sub.trialEndsAt]).toEqual(['trialing', true, new Date('2027-02-14T00:00:00Z')])
    const schedule = omise.calls.find((c) => c.path === '/schedules')?.params as URLSearchParams
    expect(Object.fromEntries(schedule)).toMatchObject({
      every: '2',
      period: 'week',
      'on[weekdays][]': 'sunday',
      start_date: '2027-02-14',
      'charge[description]': 'weekly [cslug:default:weekly:trial]',
    })
  })

  test('webhooks: signed (either secret while rotating), read from Omise again, applied once', async () => {
    const names = seen()
    const ada = user()
    const sub = await billing().subscribe(ada, { token: 'tokn_test_ok', plan: 'pro' })
    const schedule = omise.schedules.get(sub.providerId) as Record<string, unknown> & { id: string }
    const suspend = omise.event('schedule.suspend', { ...schedule })
    await send(suspend, { 'omise-signature': 'nope', 'omise-signature-timestamp': '1' }).assertStatus(400)

    schedule.status = 'suspended' // what Omise holds now
    const forged = { ...suspend, data: { ...schedule, status: 'active' } } // the delivered copy is not trusted
    await send(forged, signOmisePayload(JSON.stringify(forged), OLD_SECRET))
      .assertOk()
      .assertJson({ duplicate: false })
    await send(forged).assertJson({ duplicate: true })
    expect((await billing().subscription(ada))?.status).toBe('unpaid')
    expect(names).toEqual(['billing.subscription_created', 'billing.subscription_updated'])
  })

  test('charge events: a scheduled charge paid is InvoicePaid, failed is PaymentFailed; others are ignored', async () => {
    const names = seen()
    const ada = user()
    const sub = await billing().subscribe(ada, { token: 'tokn_test_ok', plan: 'pro' })
    const customer = (await billing().findCustomer(ada))?.providerId as string
    const charge = (status: string, schedule: string | null) => ({
      object: 'charge',
      id: omise.id('chrg'),
      amount: 99000,
      currency: 'thb',
      customer,
      schedule,
      status,
      metadata: {},
    })
    await send(omise.event('charge.create', charge('successful', sub.providerId))).assertOk()
    await send(omise.event('charge.create', charge('failed', sub.providerId))).assertOk()
    await send(omise.event('charge.create', charge('pending', sub.providerId))).assertOk()
    await send(omise.event('charge.create', charge('successful', null))).assertOk() // not a subscription's
    await send(omise.event('charge.complete', omise.charges[0] as never)).assertOk() // subscribe()'s first charge
    expect(names).toEqual([
      'billing.subscription_created',
      'billing.invoice_paid',
      'billing.payment_failed',
      'billing.invoice_paid',
    ])
  })

  test('a suspended schedule makes the subscription unpaid', async () => {
    const ada = user()
    const sub = await billing().subscribe(ada, { token: 'tokn_test_ok', plan: 'pro' })
    const schedule = omise.schedules.get(sub.providerId) as Record<string, unknown> & { id: string }
    schedule.status = 'suspended'
    await send(omise.event('schedule.suspend', schedule)).assertOk()
    const after = await billing().subscription(ada)
    expect([after?.status, after?.active(), await billing().subscribed(ada)]).toEqual(['unpaid', false, false])
  })

  test('cancel: the schedule is deleted, the subscription ends now; customer.destroy ends the rest', async () => {
    const names = seen()
    const ada = user()
    await billing().subscribe(ada, { token: 'tokn_test_ok', plan: 'pro' })
    await billing().subscribe(ada, { plan: 'weekly', subscription: 'extra' })
    const canceled = await billing().cancel(ada)
    expect([canceled?.status, canceled?.ended(), await billing().subscribed(ada)]).toEqual(['canceled', true, false])
    expect([...omise.schedules.values()].filter((s) => s.deleted)).toHaveLength(1)
    expect(await billing().cancel(ada)).toMatchObject({ status: 'canceled' }) // already ended: nothing to do

    const customer = (await billing().findCustomer(ada))?.providerId as string
    await send(omise.event('customer.destroy', { object: 'customer', id: customer, deleted: true })).assertOk()
    expect(await billing().findCustomer(ada)).toBeNull()
    expect(names).toEqual([
      'billing.subscription_created',
      'billing.subscription_created',
      'billing.subscription_canceled',
      'billing.subscription_canceled',
    ])
  })

  test('sync() reads the customer schedules from Omise; what Omise cannot do throws billing.unsupported', async () => {
    const ada = user()
    const sub = await billing().subscribe(ada, { token: 'tokn_test_ok', plan: 'pro' })
    ;(omise.schedules.get(sub.providerId) as Record<string, unknown>).status = 'expiring'
    const [change] = await billing().sync(ada)
    expect(change?.subscription.endsAt).toEqual(new Date('2037-02-28T00:00:00Z'))

    expect([billing().supports('subscribe'), billing().supports('checkout'), billing().supports('portal')]).toEqual([
      true,
      false,
      false,
    ])
    const options = { prices: ['pro'], successUrl: 'https://example.test/ok', cancelUrl: 'https://example.test/no' }
    await expect(billing().checkout(ada, options)).rejects.toMatchObject({ code: 'billing.unsupported', status: 501 })
    await expect(billing().portal(ada, { returnUrl: 'https://example.test' })).rejects.toThrow('omise')
    await expect(billing().invoices(ada)).rejects.toThrow('does not support invoices')
    expect(() => billing().stripe).toThrow('does not support billing.stripe')
    expect(billing().omise).toBeInstanceOf(OmiseClient)
  })
})
