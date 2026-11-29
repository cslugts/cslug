import { afterAll, describe, expect, test } from 'bun:test'
import { EventBus, Money } from '@cslug/core'
import { testApp } from '@cslug/testing'
import {
  Billing,
  type BillingDriver,
  type BillingEvent,
  BillingUnsupportedError,
  InvoicePaid,
  type RemoteSubscription,
  SubscriptionCreated,
} from '../src'
import { fixtureApp } from './fixture/app'

const hasDb = !!process.env.DATABASE_URL
const ada = { id: 'user-ada', email: 'ada@example.com' }

/** A provider with no hosted pages and no invoices: subscriptions and webhooks only. */
class MinimalDriver implements BillingDriver {
  readonly name = 'minimal'
  customers = new Map<string, string>()
  subs = new Map<string, RemoteSubscription>()

  async createCustomer(billableId: string) {
    const id = `mc_${billableId}`
    this.customers.set(id, billableId)
    return id
  }
  async customer(providerId: string) {
    const billableId = this.customers.get(providerId)
    return billableId ? { billableId, email: null } : null
  }
  async subscription(id: string) {
    return this.subs.get(id) as RemoteSubscription
  }
  async subscriptions(customerId: string) {
    return [...this.subs.values()].filter((s) => s.customerId === customerId)
  }
  verifyWebhook(header: (name: string) => string | undefined) {
    return header('x-minimal-signature') === 'ok'
  }
  parseWebhook(raw: string) {
    const event = JSON.parse(raw) as { id: string }
    return { id: event.id, payload: event }
  }
  async translate(payload: unknown): Promise<BillingEvent> {
    const { event } = payload as { event: BillingEvent & { amount?: number } }
    return event.kind === 'invoice_paid' ? { ...event, amount: Money.of(BigInt(event.amount), 'THB') } : event
  }
}

describe.skipIf(!hasDb)('a driver of your own', () => {
  const driver = new MinimalDriver()
  let drop = async () => {}
  const t = testApp({
    async create() {
      const f = await fixtureApp([], { driver })
      drop = f.drop
      return f.app
    },
  })
  afterAll(async () => {
    await drop()
  })
  const billing = () => t.resolve(Billing)

  test('what the driver lacks throws billing.unsupported (501); supports() tells beforehand', async () => {
    expect([billing().supports('checkout'), billing().supports('portal'), billing().supports('invoices')]).toEqual([
      false,
      false,
      false,
    ])
    const options = { prices: ['p'], successUrl: 'https://example.test/ok', cancelUrl: 'https://example.test/no' }
    const error = await billing()
      .checkout(ada, options)
      .catch((e) => e)
    expect(error).toBeInstanceOf(BillingUnsupportedError)
    expect(error).toMatchObject({ code: 'billing.unsupported', status: 501, driver: 'minimal', feature: 'checkout' })
    await expect(billing().portal(ada, { returnUrl: 'https://example.test' })).rejects.toThrow(
      'does not support portal',
    )
    await expect(billing().invoices(ada)).rejects.toThrow('does not support invoices')
    expect(() => billing().stripe).toThrow('does not support billing.stripe')
  })

  test('customers are recorded with the provider; webhooks go through the driver, once', async () => {
    const customer = await billing().customer(ada)
    expect(customer).toMatchObject({ provider: 'minimal', providerId: 'mc_user-ada' })
    driver.subs.set('ms_1', {
      id: 'ms_1',
      customerId: customer.providerId,
      name: 'default',
      status: 'active',
      trialEndsAt: null,
      currentPeriodEnd: null,
      endsAt: null,
      items: [{ id: 'mi_1', priceId: 'plan_pro', productId: null, quantity: 1 }],
    })
    const names: string[] = []
    const bus = t.resolve(EventBus)
    bus.on(SubscriptionCreated, () => {
      names.push('created')
    })
    bus.on(InvoicePaid, (e) => {
      names.push(`paid ${e.amount.amount}`)
    })

    const send = (id: string, event: Record<string, unknown>, signature = 'ok') =>
      t.post('/billing/webhook').headers({ 'x-minimal-signature': signature }).json({ id, event })
    await send('e1', { kind: 'subscription', subscriptionId: 'ms_1' }, 'bad').assertStatus(400)
    await send('e1', { kind: 'subscription', subscriptionId: 'ms_1' }).assertJson({ duplicate: false })
    await send('e1', { kind: 'subscription', subscriptionId: 'ms_1' }).assertJson({ duplicate: true })
    const paid = { kind: 'invoice_paid', customerId: 'mc_user-ada', invoiceId: 'i1', subscriptionId: 'ms_1' }
    await send('e2', { ...paid, amount: 9900 }).assertOk()
    expect(names).toEqual(['created', 'paid 9900'])
    expect(await billing().subscribed(ada)).toBe(true)
    expect((await billing().subscription(ada))?.priceId).toBe('plan_pro')
  })
})
