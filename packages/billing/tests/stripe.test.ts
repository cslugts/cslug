import { afterEach, expect, test } from 'bun:test'
import { BillingError, StripeClient, signStripePayload, stripeForm, verifyStripeSignature } from '../src'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

test('stripeForm: nested objects and arrays, booleans, dates; null unsets, undefined is left out', () => {
  const form = stripeForm({
    mode: 'subscription',
    line_items: [{ price: 'price_a', quantity: 2 }],
    metadata: { cslug_billable: 'u1' },
    allow_promotion_codes: true,
    trial_end: new Date(1_700_000_000_000),
    description: null,
    skipped: undefined,
    expand: ['customer', 'subscription'],
  })
  expect([...form]).toEqual([
    ['mode', 'subscription'],
    ['line_items[0][price]', 'price_a'],
    ['line_items[0][quantity]', '2'],
    ['metadata[cslug_billable]', 'u1'],
    ['allow_promotion_codes', 'true'],
    ['trial_end', '1700000000'],
    ['description', ''],
    ['expand[0]', 'customer'],
    ['expand[1]', 'subscription'],
  ])
})

test('StripeClient: bearer key, pinned version, idempotency key on POST, query on GET, errors mapped', async () => {
  const seen: Request[] = []
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init)
    seen.push(req)
    if (req.url.includes('/v1/fail'))
      return Response.json(
        { error: { type: 'card_error', code: 'card_declined', message: 'Your card was declined.' } },
        { status: 402 },
      )
    if (req.url.includes('/v1/down')) return new Response('oops', { status: 500 })
    return Response.json({ id: 'obj_1' })
  }) as typeof fetch
  const stripe = new StripeClient({ secret: 'sk_test_1', baseUrl: 'https://stripe.test', apiVersion: '2025-01-01' })
  await stripe.post('/v1/customers', { email: 'a@b.c' })
  await stripe.post('/v1/customers', { email: 'a@b.c' }, { idempotencyKey: 'k1' })
  await stripe.get('/v1/invoices', { customer: 'cus_1', limit: 3 })
  const [post, keyed, get] = seen as [Request, Request, Request]
  expect(post.headers.get('authorization')).toBe('Bearer sk_test_1')
  expect(post.headers.get('stripe-version')).toBe('2025-01-01')
  expect(post.headers.get('idempotency-key')).toBeTruthy()
  expect(await post.text()).toBe('email=a%40b.c')
  expect(keyed.headers.get('idempotency-key')).toBe('k1')
  expect(get.url).toBe('https://stripe.test/v1/invoices?customer=cus_1&limit=3')
  expect(get.headers.get('idempotency-key')).toBeNull()

  const declined = await stripe.post('/v1/fail').catch((e) => e)
  expect(declined).toBeInstanceOf(BillingError)
  expect(declined).toMatchObject({ code: 'billing.card_declined', status: 400, provider: { type: 'card_error' } })
  expect(await stripe.get('/v1/down').catch((e) => e)).toMatchObject({ code: 'billing.provider_error', status: 502 })
  expect(() => new StripeClient({}).get('/v1/x')).toThrow('STRIPE_SECRET')
})

test('StripeClient.list follows pages', async () => {
  const pages: Record<string, unknown> = {
    '': { data: [{ id: 'a' }, { id: 'b' }], has_more: true },
    b: { data: [{ id: 'c' }], has_more: false },
  }
  globalThis.fetch = (async (input: string | URL | Request) =>
    Response.json(pages[new URL(String(input)).searchParams.get('starting_after') ?? ''])) as typeof fetch
  const stripe = new StripeClient({ secret: 'sk', baseUrl: 'https://stripe.test' })
  expect((await stripe.list('/v1/subscriptions')).map((s) => s.id)).toEqual(['a', 'b', 'c'])
})

test('Stripe-Signature: any v1 against any secret, within the tolerance; tampering or a stale timestamp fails', () => {
  const body = '{"id":"evt_1"}'
  const now = Date.now()
  const header = signStripePayload(body, 'whsec_new')
  expect(verifyStripeSignature(header, body, ['whsec_new'])).toBe(true)
  expect(verifyStripeSignature(header, body, ['whsec_old', 'whsec_new'])).toBe(true) // rotation: either secret
  // Stripe sends one v1 per active secret during a rotation, and a v0 in test mode
  const t = Math.floor(now / 1000)
  const both = `t=${t},v1=${signStripePayload(body, 'whsec_old', t).split('v1=')[1]},v1=${signStripePayload(body, 'whsec_new', t).split('v1=')[1]},v0=abc`
  expect(verifyStripeSignature(both, body, ['whsec_new'])).toBe(true)
  expect(verifyStripeSignature(header, `${body} `, ['whsec_new'])).toBe(false)
  expect(verifyStripeSignature(header, body, ['whsec_other'])).toBe(false)
  expect(verifyStripeSignature(signStripePayload(body, 'whsec_new', t - 600), body, ['whsec_new'])).toBe(false)
  expect(verifyStripeSignature(undefined, body, ['whsec_new'])).toBe(false)
  expect(verifyStripeSignature('t=1', body, ['whsec_new'])).toBe(false)
  expect(verifyStripeSignature(header, body, [])).toBe(false)
})
