import { join } from 'node:path'
import { type Application, Clock } from '@cslug/core'
import { Database, sql } from '@cslug/database'
import { type Redirect, redirect } from '@cslug/http'
import type { BillingDriver, BillingFeature, RemoteSubscription } from './driver'
import type { OmiseClient } from './drivers/omise/client'
import { OmiseDriver } from './drivers/omise/driver'
import type { StripeClient } from './drivers/stripe/client'
import { StripeDriver } from './drivers/stripe/driver'
import { BillingUnsupportedError } from './errors'
import { SubscriptionCanceled, SubscriptionCreated, SubscriptionUpdated } from './events'
import { Subscription, type SubscriptionItem, type SubscriptionRow } from './subscription'
import type { Billable, BillingConfig, CheckoutOptions, Customer, Invoice, SubscribeOptions } from './types'

export type { CheckoutOptions, Customer } from './types'

export const BILLING_MIGRATIONS = join(import.meta.dir, '../migrations')

const billableId = (b: Billable | string) => (typeof b === 'string' ? b : String(b.id))

/** What happened to a subscription in one sync, to emit the right event. */
export type SyncChange = { subscription: Subscription; billableId: string; previous: SubscriptionRow | null }

const CUSTOMER = sql`select id, billable_id, provider, provider_id, email from cslug_billing_customers`

/**
 * Billing through a payment provider (`billing.driver`, default Stripe): hosted checkout and customer portal where
 * the provider has them, the subscriptions as last synced from webhooks, invoices. A billable is anything with an
 * `id` (a user, a team). What a driver cannot do throws `BillingUnsupportedError` (`billing.unsupported`).
 */
export class Billing {
  private active?: BillingDriver

  constructor(protected readonly app: Application) {}

  protected get config(): BillingConfig {
    return this.app.config<BillingConfig | undefined>('billing') ?? {}
  }

  /** The configured payment provider. */
  get driver(): BillingDriver {
    if (!this.active) {
      const driver = this.config.driver ?? 'stripe'
      this.active =
        driver === 'stripe'
          ? new StripeDriver(() => this.config.stripe ?? {})
          : driver === 'omise'
            ? new OmiseDriver(() => this.config.omise ?? {}, this.now)
            : driver
    }
    return this.active
  }

  /** Whether the driver can do this (`checkout`, `portal`, `invoices`, `subscribe`, `cancel`). */
  supports(feature: BillingFeature): boolean {
    return typeof this.driver[feature] === 'function'
  }

  /** The driver's method, or `BillingUnsupportedError`. */
  protected require<F extends BillingFeature>(feature: F): NonNullable<BillingDriver[F]> {
    const fn = this.driver[feature]
    if (typeof fn !== 'function') throw new BillingUnsupportedError(this.driver.name, feature)
    return fn.bind(this.driver) as NonNullable<BillingDriver[F]>
  }

  /** The Stripe client, for calls this package does not wrap: `billing.stripe.post('/v1/refunds', {...})`. */
  get stripe(): StripeClient {
    if (!(this.driver instanceof StripeDriver)) throw new BillingUnsupportedError(this.driver.name, 'billing.stripe')
    return this.driver.stripe
  }

  /** The Omise client, for calls this package does not wrap: `billing.omise.post('/refunds', {...})`. */
  get omise(): OmiseClient {
    if (!(this.driver instanceof OmiseDriver)) throw new BillingUnsupportedError(this.driver.name, 'billing.omise')
    return this.driver.omise
  }

  protected get db(): Database {
    return this.app.resolve(Database)
  }

  protected now = (): Date => this.app.resolve(Clock).now()

  // ---- customers ----

  /** The billable's customer at the configured provider, if it has one. */
  async findCustomer(billable: Billable | string): Promise<Customer | null> {
    return this.db.maybeOne<Customer>(
      sql`${CUSTOMER} where provider = ${this.driver.name} and billable_id = ${billableId(billable)}`,
    )
  }

  /** The billable's customer, created on first use (with `metadata.cslug_billable`), once even when raced. */
  async customer(billable: Billable): Promise<Customer> {
    const existing = await this.findCustomer(billable)
    if (existing) return existing
    const id = billableId(billable)
    const fields = this.config.billable ?? {}
    const email = (billable as Record<string, unknown>)[fields.email ?? 'email']
    const name = (billable as Record<string, unknown>)[fields.name ?? 'name']
    const providerId = await this.driver.createCustomer(id, {
      email: typeof email === 'string' ? email : undefined,
      name: typeof name === 'string' ? name : undefined,
    })
    await this.link(id, providerId, typeof email === 'string' ? email : null)
    return (await this.findCustomer(id)) as Customer
  }

  /** Record that `providerId` (`cus_…`) is the billable's customer. */
  protected async link(billable: string, providerId: string, email: string | null): Promise<void> {
    await this.db.exec(sql`insert into cslug_billing_customers (id, billable_id, provider, provider_id, email)
      values (${Bun.randomUUIDv7()}, ${billable}, ${this.driver.name}, ${providerId}, ${email})
      on conflict do nothing`)
  }

  // ---- hosted pages ----

  /** A hosted checkout session: `{ id, url }` (for an API client that redirects itself). */
  async checkoutSession(billable: Billable, options: CheckoutOptions): Promise<{ id: string; url: string }> {
    const checkout = this.require('checkout')
    return checkout(await this.customer(billable), options)
  }

  /** Send the billable to the provider's checkout (a subscription, or a one-off payment). */
  async checkout(billable: Billable, options: CheckoutOptions): Promise<Redirect> {
    const { url } = await this.checkoutSession(billable, options)
    return redirect().away(url).withStatus(303)
  }

  /** Send the billable to the provider's customer portal: card, plan, cancel, invoices. */
  async portal(billable: Billable, options: { returnUrl: string }): Promise<Redirect> {
    const portal = this.require('portal')
    return redirect()
      .away(await portal(await this.customer(billable), options.returnUrl))
      .withStatus(303)
  }

  // ---- subscriptions made on the server ----

  /**
   * Subscribe on the server, for providers without hosted checkout (Omise): `token` is the card token from the
   * provider's browser library. Stored and `SubscriptionCreated` emitted at once (the webhook that follows finds
   * nothing new). A declined card throws `BillingError` (400).
   */
  async subscribe(billable: Billable, options: SubscribeOptions): Promise<Subscription> {
    const subscribe = this.require('subscribe')
    const change = (await this.store(await subscribe(await this.customer(billable), options))) as SyncChange
    await emitChange(change)
    return change.subscription
  }

  /** Cancel the subscription with this name now (`SubscriptionCanceled`). Null when there is none. */
  async cancel(billable: Billable | string, name = 'default'): Promise<Subscription | null> {
    const cancel = this.require('cancel')
    const sub = await this.subscription(billable, name)
    if (!sub || sub.ended()) return sub
    const change = await this.store(await cancel(sub.providerId))
    if (change) await emitChange(change)
    return change?.subscription ?? null
  }

  // ---- subscriptions ----

  /** The billable's subscriptions, newest first. */
  async subscriptions(billable: Billable | string): Promise<Subscription[]> {
    const rows = await this.db.many<SubscriptionRow>(sql`select s.* from cslug_billing_subscriptions s
      join cslug_billing_customers c on c.id = s.customer_id
      where c.provider = ${this.driver.name} and c.billable_id = ${billableId(billable)} order by s.created_at desc`)
    if (!rows.length) return []
    const items = await this.db.many<SubscriptionItem & { subscriptionId: string }>(
      sql`select subscription_id, provider_id, price_id, product_id, quantity from cslug_billing_subscription_items
          where subscription_id in (${sql.join(rows.map((r) => r.id))})`,
    )
    return rows.map(
      (row) =>
        new Subscription(
          row,
          items.filter((i) => i.subscriptionId === row.id).map(({ subscriptionId: _s, ...i }) => i),
          this.now,
        ),
    )
  }

  /** The subscription with this name (default `default`): the current one, else the latest. */
  async subscription(billable: Billable | string, name = 'default'): Promise<Subscription | null> {
    const named = (await this.subscriptions(billable)).filter((s) => s.name === name)
    return named.find((s) => !s.ended()) ?? named[0] ?? null
  }

  /** Has an active subscription (on trial or in its grace period counts), with this price when given. */
  async subscribed(billable: Billable | string, name = 'default', options: { price?: string } = {}): Promise<boolean> {
    const sub = await this.subscription(billable, name)
    return !!sub?.active() && (!options.price || sub.hasPrice(options.price))
  }

  /** The billable's invoices, from the provider (newest first). */
  async invoices(billable: Billable | string, options: { limit?: number } = {}): Promise<Invoice[]> {
    const invoices = this.require('invoices')
    const customer = await this.findCustomer(billable)
    if (!customer) return []
    return invoices(customer, options.limit ?? 24)
  }

  // ---- sync from the provider ----

  /** Read the billable's subscriptions from the provider again (after a missed webhook). */
  async sync(billable: Billable | string): Promise<SyncChange[]> {
    const customer = await this.findCustomer(billable)
    if (!customer) return []
    const changes: SyncChange[] = []
    for (const sub of await this.driver.subscriptions(customer.providerId)) {
      const change = await this.store(sub)
      if (change) changes.push(change)
    }
    return changes
  }

  /**
   * Read one subscription from the provider and store it (webhooks call this rather than trusting the event's
   * copy: events are not delivered in order). Emits `SubscriptionCreated`, `SubscriptionUpdated` or
   * `SubscriptionCanceled`. Null when it belongs to no billable of this app.
   */
  async syncSubscription(id: string): Promise<SyncChange | null> {
    const change = await this.store(await this.driver.subscription(id))
    if (change) await emitChange(change)
    return change
  }

  /** The customer's billable, recording the link the first time (customers created by `customer()` carry it). */
  async customerByProviderId(providerId: string): Promise<Customer | null> {
    const known = await this.db.maybeOne<Customer>(
      sql`${CUSTOMER} where provider = ${this.driver.name} and provider_id = ${providerId}`,
    )
    if (known) return known
    const remote = await this.driver.customer(providerId)
    if (!remote?.billableId) return null
    await this.link(remote.billableId, providerId, remote.email)
    return this.findCustomer(remote.billableId)
  }

  /** @internal Upsert a provider subscription and its items. */
  async store(sub: RemoteSubscription): Promise<SyncChange | null> {
    const customer = await this.customerByProviderId(sub.customerId)
    if (!customer) return null
    const first = sub.items[0]
    const values = {
      priceId: first?.priceId ?? null,
      quantity: first?.quantity ?? null,
    }
    return this.db.transaction(async () => {
      const previous = await this.db.maybeOne<SubscriptionRow>(
        sql`select * from cslug_billing_subscriptions where provider_id = ${sub.id} for update`,
      )
      const row = await this.db.one<SubscriptionRow>(sql`insert into cslug_billing_subscriptions
          (id, customer_id, name, provider_id, status, price_id, quantity, trial_ends_at, current_period_end, ends_at)
        values (${Bun.randomUUIDv7()}, ${customer.id}, ${sub.name}, ${sub.id}, ${sub.status}, ${values.priceId},
          ${values.quantity}, ${sub.trialEndsAt}, ${sub.currentPeriodEnd}, ${sub.endsAt})
        on conflict (provider_id) do update set status = excluded.status, price_id = excluded.price_id,
          quantity = excluded.quantity, trial_ends_at = excluded.trial_ends_at,
          current_period_end = excluded.current_period_end, ends_at = excluded.ends_at, updated_at = now()
        returning *`)
      await this.db.exec(sql`delete from cslug_billing_subscription_items where subscription_id = ${row.id}`)
      const list: SubscriptionItem[] = sub.items.map((i) => ({
        providerId: i.id,
        priceId: i.priceId,
        productId: i.productId,
        quantity: i.quantity,
      }))
      for (const i of list)
        await this.db.exec(sql`insert into cslug_billing_subscription_items
            (id, subscription_id, provider_id, price_id, product_id, quantity)
          values (${Bun.randomUUIDv7()}, ${row.id}, ${i.providerId}, ${i.priceId}, ${i.productId}, ${i.quantity})`)
      return { subscription: new Subscription(row, list, this.now), billableId: customer.billableId, previous }
    })
  }

  /** @internal A customer deleted at the provider: its subscriptions end now, and the link is removed. */
  async forgetCustomer(providerId: string): Promise<void> {
    const customer = await this.db.maybeOne<Customer>(
      sql`${CUSTOMER} where provider = ${this.driver.name} and provider_id = ${providerId}`,
    )
    if (!customer) return
    for (const sub of await this.subscriptions(customer.billableId))
      if (!sub.ended()) await SubscriptionCanceled.emit({ ...payload(sub, customer.billableId), endsAt: this.now() })
    await this.db.exec(sql`delete from cslug_billing_customers where id = ${customer.id}`)
  }

  /** @internal The billable of a provider customer id, or null. */
  async billableOf(providerId: string | null): Promise<string | null> {
    if (!providerId) return null
    return (await this.customerByProviderId(providerId).catch(() => null))?.billableId ?? null
  }
}

const payload = (sub: Subscription, billable: string) => ({
  billableId: billable,
  name: sub.name,
  subscriptionId: sub.providerId,
  status: sub.status,
  priceId: sub.priceId,
})

/** The event for a stored change: created, cancelled (first time it has an end), or updated. */
export async function emitChange({ subscription: sub, billableId: billable, previous }: SyncChange): Promise<void> {
  const base = payload(sub, billable)
  if (!previous) {
    await SubscriptionCreated.emit(base)
    return
  }
  const wasCanceled = previous.endsAt !== null || previous.status === 'canceled'
  if (sub.canceled() && !wasCanceled) {
    await SubscriptionCanceled.emit({ ...base, endsAt: sub.endsAt })
    return
  }
  if (previous.status !== sub.status || previous.priceId !== sub.priceId || previous.quantity !== sub.quantity)
    await SubscriptionUpdated.emit({ ...base, previousStatus: previous.status })
}
