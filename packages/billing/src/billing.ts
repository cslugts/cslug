import { join } from 'node:path'
import { type Application, Clock, CslugError, Money } from '@cslug/core'
import { Database, sql } from '@cslug/database'
import { type Redirect, redirect } from '@cslug/http'
import { SubscriptionCanceled, SubscriptionCreated, SubscriptionUpdated } from './events'
import { StripeClient, type StripeObject } from './stripe'
import { Subscription, type SubscriptionItem, type SubscriptionRow } from './subscription'
import type { Billable, BillingConfig, Invoice } from './types'

export const BILLING_MIGRATIONS = join(import.meta.dir, '../migrations')

/** The Stripe customer of a billable (`cslug_billing_customers`). */
export type Customer = { id: string; billableId: string; providerId: string; email: string | null }

export type CheckoutOptions = {
  /** Price ids (`price_…`), or `{ price, quantity }`. */
  prices: (string | { price: string; quantity?: number })[]
  /** `subscription` (default) or a one-off `payment`. */
  mode?: 'subscription' | 'payment'
  /** Absolute URLs. Stripe replaces `{CHECKOUT_SESSION_ID}` in `successUrl`. */
  successUrl: string
  cancelUrl: string
  /** The subscription's name in the app (default `default`): a user can have several (`default`, `seats`…). */
  subscription?: string
  trialDays?: number
  allowPromotionCodes?: boolean
  /** Kept on the session (and the payment or subscription): yours to read in events. */
  metadata?: Record<string, string>
  /** Any other Checkout Session parameter, as Stripe names it (`automatic_tax`, `locale`…). */
  stripe?: Record<string, unknown>
}

type StripeSubscription = StripeObject & {
  customer: string | { id: string }
  status: string
  metadata?: Record<string, string>
  trial_end?: number | null
  current_period_end?: number | null
  cancel_at_period_end?: boolean
  cancel_at?: number | null
  ended_at?: number | null
  items: {
    data: {
      id: string
      quantity?: number
      current_period_end?: number
      price: { id: string; product: string | { id: string } }
    }[]
  }
}

const date = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null)
const idOf = (v: string | { id: string } | null | undefined) =>
  v === null || v === undefined ? null : typeof v === 'string' ? v : v.id
const billableId = (b: Billable | string) => (typeof b === 'string' ? b : String(b.id))

/** What happened to a subscription in one sync, to emit the right event. */
export type SyncChange = { subscription: Subscription; billableId: string; previous: SubscriptionRow | null }

/**
 * Billing with Stripe: Checkout and the customer portal (Stripe's hosted pages), the subscriptions as last synced
 * from webhooks, invoices. A billable is anything with an `id` (a user, a team).
 */
export class Billing {
  private client?: StripeClient

  constructor(protected readonly app: Application) {}

  protected get config(): BillingConfig {
    return this.app.config<BillingConfig | undefined>('billing') ?? {}
  }

  /** The Stripe client, for calls this package does not wrap: `billing.stripe.post('/v1/refunds', {...})`. */
  get stripe(): StripeClient {
    this.client ??= new StripeClient(this.config.stripe ?? {})
    return this.client
  }

  protected get db(): Database {
    return this.app.resolve(Database)
  }

  protected now = (): Date => this.app.resolve(Clock).now()

  // ---- customers ----

  /** The billable's Stripe customer, if it has one. */
  async findCustomer(billable: Billable | string): Promise<Customer | null> {
    return this.db.maybeOne<Customer>(
      sql`select id, billable_id, provider_id, email from cslug_billing_customers where billable_id = ${billableId(billable)}`,
    )
  }

  /** The billable's Stripe customer, created on first use (with `metadata.cslug_billable`), once even when raced. */
  async customer(billable: Billable): Promise<Customer> {
    const existing = await this.findCustomer(billable)
    if (existing) return existing
    const id = billableId(billable)
    const fields = this.config.billable ?? {}
    const email = (billable as Record<string, unknown>)[fields.email ?? 'email']
    const name = (billable as Record<string, unknown>)[fields.name ?? 'name']
    // the same key for concurrent first checkouts: Stripe answers both with one customer
    const created = await this.stripe.post(
      '/v1/customers',
      {
        email: typeof email === 'string' ? email : undefined,
        name: typeof name === 'string' ? name : undefined,
        metadata: { cslug_billable: id },
      },
      { idempotencyKey: `cslug-customer-${id}` },
    )
    await this.link(id, created.id, typeof email === 'string' ? email : null)
    return (await this.findCustomer(id)) as Customer
  }

  /** Record that `providerId` (`cus_…`) is the billable's customer. */
  protected async link(billable: string, providerId: string, email: string | null): Promise<void> {
    await this.db.exec(sql`insert into cslug_billing_customers (id, billable_id, provider_id, email)
      values (${Bun.randomUUIDv7()}, ${billable}, ${providerId}, ${email})
      on conflict do nothing`)
  }

  // ---- hosted pages ----

  /** A Stripe Checkout Session: `{ id, url }` (for an API client that redirects itself). */
  async checkoutSession(billable: Billable, options: CheckoutOptions): Promise<{ id: string; url: string }> {
    const id = billableId(billable)
    const mode = options.mode ?? 'subscription'
    const name = options.subscription ?? 'default'
    const customer = await this.customer(billable)
    const metadata = {
      ...options.metadata,
      cslug_billable: id,
      ...(mode === 'subscription' ? { cslug_subscription: name } : {}),
    }
    const session = await this.stripe.post<{ id: string; url: string }>('/v1/checkout/sessions', {
      mode,
      customer: customer.providerId,
      client_reference_id: id,
      line_items: options.prices.map((p) =>
        typeof p === 'string' ? { price: p, quantity: 1 } : { quantity: 1, ...p },
      ),
      success_url: options.successUrl,
      cancel_url: options.cancelUrl,
      allow_promotion_codes: options.allowPromotionCodes,
      metadata,
      ...(mode === 'subscription'
        ? { subscription_data: { trial_period_days: options.trialDays, metadata } }
        : { payment_intent_data: { metadata } }),
      ...options.stripe,
    })
    return { id: session.id, url: session.url }
  }

  /** Send the billable to Stripe Checkout (a subscription, or a one-off payment). */
  async checkout(billable: Billable, options: CheckoutOptions): Promise<Redirect> {
    const { url } = await this.checkoutSession(billable, options)
    return redirect().away(url).withStatus(303)
  }

  /** Send the billable to Stripe's customer portal: card, plan, cancel, invoices. */
  async portal(billable: Billable, options: { returnUrl: string }): Promise<Redirect> {
    const customer = await this.customer(billable)
    const session = await this.stripe.post<{ url: string }>('/v1/billing_portal/sessions', {
      customer: customer.providerId,
      return_url: options.returnUrl,
    })
    return redirect().away(session.url).withStatus(303)
  }

  // ---- subscriptions ----

  /** The billable's subscriptions, newest first. */
  async subscriptions(billable: Billable | string): Promise<Subscription[]> {
    const rows = await this.db.many<SubscriptionRow>(sql`select s.* from cslug_billing_subscriptions s
      join cslug_billing_customers c on c.id = s.customer_id
      where c.billable_id = ${billableId(billable)} order by s.created_at desc`)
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

  /** The billable's invoices, from Stripe (newest first). */
  async invoices(billable: Billable | string, options: { limit?: number } = {}): Promise<Invoice[]> {
    const customer = await this.findCustomer(billable)
    if (!customer) return []
    type StripeInvoice = StripeObject & {
      number: string | null
      status: string
      total: number
      currency: string
      created: number
      hosted_invoice_url: string | null
      invoice_pdf: string | null
      subscription?: string | { id: string } | null
      parent?: { subscription_details?: { subscription?: string | null } | null } | null
    }
    const list = await this.stripe.get<{ data: StripeInvoice[] }>('/v1/invoices', {
      customer: customer.providerId,
      limit: options.limit ?? 24,
    })
    return list.data.map((i) => ({
      id: i.id,
      number: i.number,
      status: i.status,
      total: Money.of(BigInt(i.total), i.currency.toUpperCase()),
      date: new Date(i.created * 1000),
      hostedUrl: i.hosted_invoice_url,
      pdfUrl: i.invoice_pdf,
      subscriptionId: idOf(i.subscription) ?? i.parent?.subscription_details?.subscription ?? null,
    }))
  }

  // ---- sync from Stripe ----

  /** Read the billable's subscriptions from Stripe again (after a missed webhook). */
  async sync(billable: Billable | string): Promise<SyncChange[]> {
    const customer = await this.findCustomer(billable)
    if (!customer) return []
    const list = await this.stripe.list<StripeSubscription>('/v1/subscriptions', {
      customer: customer.providerId,
      status: 'all',
    })
    const changes: SyncChange[] = []
    for (const sub of list) {
      const change = await this.store(sub)
      if (change) changes.push(change)
    }
    return changes
  }

  /**
   * Read one subscription from Stripe and store it (webhooks call this rather than trusting the event's copy:
   * Stripe does not deliver events in order). Emits `SubscriptionCreated`, `SubscriptionUpdated` or
   * `SubscriptionCanceled`. Null when it belongs to no billable of this app.
   */
  async syncSubscription(id: string): Promise<SyncChange | null> {
    const change = await this.store(await this.stripe.get<StripeSubscription>(`/v1/subscriptions/${id}`))
    if (change) await emitChange(change)
    return change
  }

  /** The customer's billable, recording the link the first time (customers created by `customer()` carry it). */
  async customerByProviderId(providerId: string): Promise<Customer | null> {
    const known = await this.db.maybeOne<Customer>(
      sql`select id, billable_id, provider_id, email from cslug_billing_customers where provider_id = ${providerId}`,
    )
    if (known) return known
    const remote = await this.stripe.get<
      StripeObject & { deleted?: boolean; email?: string | null; metadata?: Record<string, string> }
    >(`/v1/customers/${providerId}`)
    const billable = remote.metadata?.cslug_billable
    if (remote.deleted || !billable) return null
    await this.link(billable, providerId, remote.email ?? null)
    return this.findCustomer(billable)
  }

  /** @internal Upsert a Stripe subscription and its items. */
  async store(sub: StripeSubscription): Promise<SyncChange | null> {
    const customer = await this.customerByProviderId(idOf(sub.customer) as string)
    if (!customer) return null
    const items = sub.items?.data ?? []
    const first = items[0]
    const periodEnd = date(sub.current_period_end ?? first?.current_period_end)
    const endsAt = date(sub.ended_at) ?? (sub.cancel_at_period_end ? periodEnd : date(sub.cancel_at))
    const values = {
      name: sub.metadata?.cslug_subscription ?? 'default',
      status: sub.status,
      priceId: first?.price.id ?? null,
      quantity: first?.quantity ?? null,
      trialEndsAt: date(sub.trial_end),
      currentPeriodEnd: periodEnd,
      endsAt,
    }
    return this.db.transaction(async () => {
      const previous = await this.db.maybeOne<SubscriptionRow>(
        sql`select * from cslug_billing_subscriptions where provider_id = ${sub.id} for update`,
      )
      const row = await this.db.one<SubscriptionRow>(sql`insert into cslug_billing_subscriptions
          (id, customer_id, name, provider_id, status, price_id, quantity, trial_ends_at, current_period_end, ends_at)
        values (${Bun.randomUUIDv7()}, ${customer.id}, ${values.name}, ${sub.id}, ${values.status}, ${values.priceId},
          ${values.quantity}, ${values.trialEndsAt}, ${values.currentPeriodEnd}, ${values.endsAt})
        on conflict (provider_id) do update set status = excluded.status, price_id = excluded.price_id,
          quantity = excluded.quantity, trial_ends_at = excluded.trial_ends_at,
          current_period_end = excluded.current_period_end, ends_at = excluded.ends_at, updated_at = now()
        returning *`)
      await this.db.exec(sql`delete from cslug_billing_subscription_items where subscription_id = ${row.id}`)
      const list: SubscriptionItem[] = items.map((i) => ({
        providerId: i.id,
        priceId: i.price.id,
        productId: idOf(i.price.product),
        quantity: i.quantity ?? null,
      }))
      for (const i of list)
        await this.db.exec(sql`insert into cslug_billing_subscription_items
            (id, subscription_id, provider_id, price_id, product_id, quantity)
          values (${Bun.randomUUIDv7()}, ${row.id}, ${i.providerId}, ${i.priceId}, ${i.productId}, ${i.quantity})`)
      return { subscription: new Subscription(row, list, this.now), billableId: customer.billableId, previous }
    })
  }

  /** @internal A customer deleted in Stripe: its subscriptions end now, and the link is removed. */
  async forgetCustomer(providerId: string): Promise<void> {
    const customer = await this.db.maybeOne<Customer>(
      sql`select id, billable_id, provider_id, email from cslug_billing_customers where provider_id = ${providerId}`,
    )
    if (!customer) return
    for (const sub of await this.subscriptions(customer.billableId))
      if (!sub.ended()) await SubscriptionCanceled.emit({ ...payload(sub, customer.billableId), endsAt: this.now() })
    await this.db.exec(sql`delete from cslug_billing_customers where id = ${customer.id}`)
  }

  /** @internal The billable of a Stripe customer id, or null. */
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

/** A billable id from Stripe metadata, or a configuration error. */
export const requireBillable = (metadata: Record<string, string> | undefined, what: string): string => {
  const id = metadata?.cslug_billable
  if (!id) throw new CslugError('billing.no_billable', `${what} has no cslug_billable metadata`)
  return id
}
