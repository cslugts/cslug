import { Money } from '@cslug/core'
import type { BillingDriver, BillingEvent, RemoteCustomer, RemoteSubscription } from '../../driver'
import { BillingError } from '../../errors'
import type { BillingConfig, Customer, OmisePlan, SubscribeOptions } from '../../types'
import { OmiseClient, type OmiseObject } from './client'
import { verifyOmiseSignature } from './signature'

type OmiseSchedule = OmiseObject & {
  status?: string
  deleted?: boolean
  start_on?: string | null
  end_on?: string | null
  ended_at?: string | null
  next_occurrences_on?: string[]
  charge?: { id?: string; customer?: unknown; description?: string | null } | null
}

type OmiseCharge = OmiseObject & {
  status?: string
  amount?: number
  currency?: string
  customer?: unknown
  schedule?: unknown
  metadata?: Record<string, string> | null
  failure_code?: string | null
  failure_message?: string | null
}

type OmiseEvent = { id: string; key: string; data: Record<string, unknown> }

const DAY = 86_400_000
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
/** How long a schedule runs: Omise requires an end date. */
const YEARS = 10

const idOf = (v: unknown): string | null =>
  typeof v === 'string' ? v : v && typeof v === 'object' && 'id' in v ? String((v as { id: unknown }).id) : null
const day = (d: Date) => d.toISOString().slice(0, 10)
const parseDay = (s: string | null | undefined) => (s ? new Date(`${s.slice(0, 10)}T00:00:00Z`) : null)
const parseTime = (s: string | null | undefined) => (s ? new Date(s) : null)

/** Omise schedules carry no metadata: the name and plan ride in the charge description, `… [cslug:name:plan]`. */
const TAG = /\[cslug:([^:\]]+):([^:\]]+)(:trial)?\]$/
const tag = (name: string, plan: string, trial: boolean) => `[cslug:${name}:${plan}${trial ? ':trial' : ''}]`

/** The first day after one period. Monthly schedules run on day 1–28 (Omise has no 29–31). */
function advance(from: Date, plan: OmisePlan): Date {
  const every = plan.every ?? 1
  if (plan.period === 'day') return new Date(from.getTime() + every * DAY)
  if (plan.period === 'week') return new Date(from.getTime() + every * 7 * DAY)
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + every, 1))
  d.setUTCDate(Math.min(from.getUTCDate(), 28))
  return d
}

/** An Omise schedule in cslug's terms. */
export function fromOmiseSchedule(s: OmiseSchedule, now: Date): RemoteSubscription {
  const match = TAG.exec(s.charge?.description ?? '')
  const plan = match?.[2] ?? null
  const startOn = parseDay(s.start_on)
  const endOn = parseDay(s.end_on)
  let status: string
  let endsAt: Date | null = null
  if (s.deleted || s.status === 'deleted') {
    status = 'canceled'
    endsAt = parseTime(s.ended_at) ?? now
  } else if (s.status === 'expired') {
    status = 'canceled'
    endsAt = parseTime(s.ended_at) ?? endOn
  } else if (s.status === 'suspended')
    status = 'unpaid' // three failed daily retries: Omise stopped it
  else if (s.status === 'paused') status = 'paused'
  else {
    const trialing = !!match?.[3] && !!startOn && startOn.getTime() > now.getTime()
    status = trialing ? 'trialing' : 'active'
    if (s.status === 'expiring') endsAt = endOn
  }
  return {
    id: s.id,
    customerId: idOf(s.charge?.customer) as string,
    name: match?.[1] ?? 'default',
    status,
    trialEndsAt: status === 'trialing' ? startOn : null,
    currentPeriodEnd: parseDay(s.next_occurrences_on?.[0]),
    endsAt,
    items: plan ? [{ id: s.charge?.id ?? `${s.id}_charge`, priceId: plan, productId: null, quantity: 1 }] : [],
  }
}

/**
 * Omise (Southeast Asia and Japan): subscriptions are charge schedules on a saved card, created on the server
 * (`billing.subscribe()`, with a token from Omise.js). No hosted checkout, no customer portal, no invoices.
 * Webhooks are signed with `Omise-Signature`, and each event is read from Omise again before it is applied.
 */
export class OmiseDriver implements BillingDriver {
  readonly name = 'omise'
  private client?: OmiseClient

  constructor(
    private readonly config: () => NonNullable<BillingConfig['omise']>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** The Omise client, for calls this package does not wrap. */
  get omise(): OmiseClient {
    this.client ??= new OmiseClient(this.config())
    return this.client
  }

  /** A plan from `omise.plans`. */
  plan(key: string): OmisePlan {
    const plan = this.config().plans?.[key]
    if (!plan) throw new BillingError('billing.unknown_plan', `No Omise plan "${key}" in config/billing.ts`, 500)
    return plan
  }

  async createCustomer(billableId: string, details: { email?: string; name?: string }): Promise<string> {
    const created = await this.omise.post('/customers', {
      email: details.email,
      description: details.name,
      metadata: { cslug_billable: billableId },
    })
    return created.id
  }

  async customer(providerId: string): Promise<RemoteCustomer | null> {
    const remote = await this.omise.get<
      OmiseObject & { deleted?: boolean; email?: string | null; metadata?: Record<string, string> | null }
    >(`/customers/${providerId}`)
    if (remote.deleted) return null
    return { billableId: remote.metadata?.cslug_billable ?? null, email: remote.email ?? null }
  }

  async subscription(id: string): Promise<RemoteSubscription> {
    return fromOmiseSchedule(await this.omise.get<OmiseSchedule>(`/schedules/${id}`), this.now())
  }

  async subscriptions(customerId: string): Promise<RemoteSubscription[]> {
    const list = await this.omise.list<OmiseSchedule>(`/customers/${customerId}/schedules`)
    return list.filter((s) => s.charge).map((s) => fromOmiseSchedule(s, this.now()))
  }

  /**
   * Save the card (when a token is given), charge the first period now (a declined card throws, and nothing is
   * scheduled), then schedule the next charges. With `trialDays`, nothing is charged until the trial ends.
   */
  async subscribe(customer: Customer, options: SubscribeOptions): Promise<RemoteSubscription> {
    const plan = this.plan(options.plan)
    const name = options.subscription ?? 'default'
    const description = plan.description ?? options.plan
    const charge = { customer: customer.providerId, amount: String(plan.amount), currency: plan.currency }
    if (options.token) await this.omise.patch(`/customers/${customer.providerId}`, { card: options.token })
    const today = new Date(`${day(this.now())}T00:00:00Z`)
    const trial = !!options.trialDays
    let start: Date
    if (trial) start = new Date(today.getTime() + (options.trialDays as number) * DAY)
    else {
      const first = await this.omise.post<OmiseCharge>('/charges', {
        ...charge,
        description,
        metadata: { cslug_billable: customer.billableId, cslug_subscription: name, cslug_plan: options.plan },
      })
      if (first.status !== 'successful')
        throw new BillingError(
          `billing.${first.failure_code ?? 'charge_failed'}`,
          `Omise: ${first.failure_message ?? 'the charge did not succeed'}`,
          400,
          { type: 'omise', code: first.failure_code ?? undefined },
        )
      start = advance(today, plan)
    }
    const on =
      plan.period === 'month'
        ? { days_of_month: [start.getUTCDate()] }
        : plan.period === 'week'
          ? { weekdays: [WEEKDAYS[start.getUTCDay()]] }
          : undefined
    const end = new Date(start)
    end.setUTCFullYear(end.getUTCFullYear() + YEARS)
    const schedule = await this.omise.post<OmiseSchedule>('/schedules', {
      every: plan.every ?? 1,
      period: plan.period,
      on,
      start_date: day(start),
      end_date: day(end),
      charge: { ...charge, description: `${description} ${tag(name, options.plan, trial)}` },
    })
    return fromOmiseSchedule(schedule, this.now())
  }

  /** Delete the schedule: no more charges, and access ends now. */
  async cancel(subscriptionId: string): Promise<RemoteSubscription> {
    const before = await this.omise.get<OmiseSchedule>(`/schedules/${subscriptionId}`)
    const deleted = await this.omise.delete<OmiseSchedule>(`/schedules/${subscriptionId}`)
    return fromOmiseSchedule(
      { ...before, ...deleted, charge: deleted.charge ?? before.charge, deleted: true },
      this.now(),
    )
  }

  verifyWebhook(header: (name: string) => string | undefined, raw: string): boolean {
    const secret = this.config().webhookSecret
    const secrets = secret === undefined ? [] : Array.isArray(secret) ? secret : [secret]
    return verifyOmiseSignature(header('omise-signature'), header('omise-signature-timestamp'), raw, secrets)
  }

  parseWebhook(raw: string): { id: string; payload: unknown } {
    const event = JSON.parse(raw) as OmiseEvent
    return { id: event.id, payload: event }
  }

  async translate(payload: unknown): Promise<BillingEvent> {
    // read the event from Omise again: its copy is the one to trust
    const event = await this.omise.get<OmiseEvent & OmiseObject>(`/events/${(payload as OmiseEvent).id}`)
    const data = event.data ?? {}
    if (event.key.startsWith('schedule.')) return { kind: 'subscription', subscriptionId: String(data.id) }
    if (event.key === 'customer.destroy') return { kind: 'customer_deleted', customerId: String(data.id) }
    if (event.key !== 'charge.create' && event.key !== 'charge.complete') return { kind: 'ignored' }
    const charge = data as OmiseCharge
    const customerId = idOf(charge.customer)
    const subscriptionId = idOf(charge.schedule)
    // only the charges of subscriptions: a schedule's, or the first one subscribe() made
    if (!customerId || (!subscriptionId && !charge.metadata?.cslug_plan)) return { kind: 'ignored' }
    const amount = Money.of(BigInt(charge.amount ?? 0), String(charge.currency ?? 'thb').toUpperCase())
    const base = { customerId, invoiceId: charge.id, subscriptionId, amount }
    if (charge.status === 'successful') return { kind: 'invoice_paid', ...base }
    if (charge.status === 'failed') return { kind: 'payment_failed', ...base, attempt: 1 }
    return { kind: 'ignored' }
  }
}
