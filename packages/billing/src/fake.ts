import { type Application, currentApp, type Money } from '@cslug/core'
import { sql } from '@cslug/database'
import { type Redirect, redirect } from '@cslug/http'
import { Billing, type CheckoutOptions, type Customer, type SyncChange } from './billing'
import { signOmisePayload } from './drivers/omise/signature'
import { signStripePayload } from './drivers/stripe/signature'
import type { Subscription } from './subscription'
import type { Billable, BillingConfig, Invoice, SubscribeOptions } from './types'

const idOf = (b: Billable | string) => (typeof b === 'string' ? b : String(b.id))

export type FakeSubscription = Partial<SubscribeOptions> & {
  name?: string
  /** Default: `plan`, else `price_fake`. */
  price?: string
  product?: string
  quantity?: number
  status?: string
  trialEndsAt?: Date | null
  endsAt?: Date | null
  currentPeriodEnd?: Date | null
}

/**
 * `fakes: ['billing']`: the payment provider is never called. Customers and subscriptions are local rows;
 * `checkout()` records the session and, for a subscription, subscribes at once (as the webhook would), then goes to
 * `successUrl`; `portal()` goes to `returnUrl`. `t.billing.subscribe(user, { price })` sets a state directly.
 */
export class BillingFake extends Billing {
  readonly checkouts: { billableId: string; options: CheckoutOptions }[] = []
  readonly portals: { billableId: string; returnUrl: string }[] = []
  readonly subscribes: { billableId: string; options: FakeSubscription }[] = []
  private readonly invoiceList = new Map<string, Invoice[]>()
  private n = 0

  constructor(app: Application) {
    super(app)
  }

  override async customer(billable: Billable): Promise<Customer> {
    const existing = await this.findCustomer(billable)
    if (existing) return existing
    const email = (billable as Record<string, unknown>)[this.config.billable?.email ?? 'email']
    await this.link(idOf(billable), `cus_fake_${idOf(billable)}`, typeof email === 'string' ? email : null)
    return (await this.findCustomer(billable)) as Customer
  }

  /**
   * Give the billable a subscription (default: `default`, active, price `price_fake`). Also stands in for
   * `billing.subscribe(user, { token, plan, subscription?, trialDays? })`: `plan` is the price.
   */
  override async subscribe(billable: Billable, options: FakeSubscription = {}): Promise<Subscription> {
    this.subscribes.push({ billableId: idOf(billable), options })
    const customer = await this.customer(billable)
    const name = options.name ?? options.subscription ?? 'default'
    const price = options.price ?? options.plan ?? 'price_fake'
    const trial = options.trialDays
      ? { status: 'trialing', trialEndsAt: new Date(this.now().getTime() + options.trialDays * 86_400_000) }
      : {}
    options = { ...trial, ...options }
    const id = `sub_fake_${++this.n}_${Date.now()}`
    const row = await this.db.one<{ id: string }>(sql`insert into cslug_billing_subscriptions
        (id, customer_id, name, provider_id, status, price_id, quantity, trial_ends_at, current_period_end, ends_at)
      values (${Bun.randomUUIDv7()}, ${customer.id}, ${name}, ${id}, ${options.status ?? 'active'},
        ${price}, ${options.quantity ?? 1}, ${options.trialEndsAt ?? null},
        ${options.currentPeriodEnd ?? new Date(this.now().getTime() + 30 * 86_400_000)}, ${options.endsAt ?? null})
      returning id`)
    await this.db.exec(sql`insert into cslug_billing_subscription_items
        (id, subscription_id, provider_id, price_id, product_id, quantity)
      values (${Bun.randomUUIDv7()}, ${row.id}, ${`si_fake_${this.n}`}, ${price},
        ${options.product ?? null}, ${options.quantity ?? 1})`)
    return (await this.subscriptions(billable)).find((s) => s.providerId === id) as Subscription
  }

  /** Cancel now: the subscription ends at the fake clock's now. */
  override async cancel(billable: Billable | string, name = 'default'): Promise<Subscription | null> {
    const sub = await this.subscription(billable, name)
    if (!sub || sub.ended()) return sub
    await this.db.exec(sql`update cslug_billing_subscriptions set status = 'canceled', ends_at = ${this.now()}
      where provider_id = ${sub.providerId}`)
    return this.subscription(billable, name)
  }

  override async checkoutSession(billable: Billable, options: CheckoutOptions): Promise<{ id: string; url: string }> {
    await this.customer(billable)
    this.checkouts.push({ billableId: idOf(billable), options })
    const id = `cs_fake_${++this.n}`
    const first = options.prices[0]
    if ((options.mode ?? 'subscription') === 'subscription' && first !== undefined)
      await this.subscribe(billable, {
        name: options.subscription,
        price: typeof first === 'string' ? first : first.price,
        quantity: typeof first === 'string' ? 1 : first.quantity,
        ...(options.trialDays
          ? { status: 'trialing', trialEndsAt: new Date(this.now().getTime() + options.trialDays * 86_400_000) }
          : {}),
      })
    return { id, url: options.successUrl.replace('{CHECKOUT_SESSION_ID}', id) }
  }

  override async checkout(billable: Billable, options: CheckoutOptions): Promise<Redirect> {
    const { url } = await this.checkoutSession(billable, options)
    return redirect().to(url).withStatus(303)
  }

  override async portal(billable: Billable, options: { returnUrl: string }): Promise<Redirect> {
    await this.customer(billable)
    this.portals.push({ billableId: idOf(billable), returnUrl: options.returnUrl })
    return redirect().to(options.returnUrl).withStatus(303)
  }

  /** The invoices `invoices(billable)` returns. */
  setInvoices(billable: Billable | string, invoices: (Partial<Invoice> & { total: Money })[]): this {
    this.invoiceList.set(
      idOf(billable),
      invoices.map((i, k) => ({
        id: `in_fake_${k + 1}`,
        number: null,
        status: 'paid',
        date: this.now(),
        hostedUrl: null,
        pdfUrl: null,
        subscriptionId: null,
        ...i,
      })),
    )
    return this
  }

  override async invoices(billable: Billable | string): Promise<Invoice[]> {
    return this.invoiceList.get(idOf(billable)) ?? []
  }

  override async sync(): Promise<SyncChange[]> {
    return []
  }

  override async syncSubscription(): Promise<SyncChange | null> {
    return null
  }

  /** A checkout was started (for this price, by this billable, when given). */
  assertCheckout(
    match: { price?: string; billable?: Billable | string; mode?: 'subscription' | 'payment' } = {},
  ): void {
    const found = this.checkouts.some(
      ({ billableId, options }) =>
        (!match.billable || billableId === idOf(match.billable)) &&
        (!match.mode || (options.mode ?? 'subscription') === match.mode) &&
        (!match.price || options.prices.some((p) => (typeof p === 'string' ? p : p.price) === match.price)),
    )
    if (!found)
      throw new Error(
        `Expected a checkout${match.price ? ` for ${match.price}` : ''}, got ${
          this.checkouts
            .map((c) => c.options.prices.map((p) => (typeof p === 'string' ? p : p.price)).join('+'))
            .join(', ') || 'none'
        }`,
      )
  }

  assertNoCheckout(): void {
    if (this.checkouts.length) throw new Error(`Expected no checkout, got ${this.checkouts.length}`)
  }

  assertPortal(billable?: Billable | string): void {
    if (!this.portals.some((p) => !billable || p.billableId === idOf(billable)))
      throw new Error('Expected a visit to the customer portal')
  }
}

/** `fakes: ['billing']`. */
export function installBillingFake(app: Application): BillingFake {
  const fake = new BillingFake(app)
  app.swap(Billing, fake)
  return fake
}

/**
 * Headers that sign a Stripe event with the app's webhook secret, for a test that posts to the webhook route:
 * `t.post('/billing/webhook').headers(stripeHeaders(event)).json(event)`.
 */
export function stripeHeaders(event: unknown, app: Application = currentApp()): Record<string, string> {
  const secret = app.config<BillingConfig | undefined>('billing')?.stripe?.webhookSecret
  const first = Array.isArray(secret) ? secret[0] : secret
  if (!first) throw new Error('stripeHeaders() needs billing.stripe.webhookSecret in the test config')
  return { 'stripe-signature': signStripePayload(JSON.stringify(event), first) }
}

/**
 * Headers that sign an Omise event with the app's webhook secret, for a test that posts to the webhook route:
 * `t.post('/billing/webhook').headers(omiseHeaders(event)).json(event)`.
 */
export function omiseHeaders(event: unknown, app: Application = currentApp()): Record<string, string> {
  const secret = app.config<BillingConfig | undefined>('billing')?.omise?.webhookSecret
  const first = Array.isArray(secret) ? secret[0] : secret
  if (!first) throw new Error('omiseHeaders() needs billing.omise.webhookSecret in the test config')
  return signOmisePayload(JSON.stringify(event), first)
}
