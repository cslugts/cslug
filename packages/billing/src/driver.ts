import type { Money } from '@cslug/core'
import type { CheckoutOptions, Customer, Invoice, SubscribeOptions } from './types'

/** A subscription as the provider has it, in cslug's terms. Statuses use Stripe's names (`active`, `past_due`…). */
export type RemoteSubscription = {
  id: string
  /** The provider's customer id. */
  customerId: string
  /** The subscription's name in the app (`default` unless checkout gave another). */
  name: string
  status: string
  trialEndsAt: Date | null
  currentPeriodEnd: Date | null
  /** When access stops: set once it is cancelled (at the period end, or now). */
  endsAt: Date | null
  items: { id: string; priceId: string; productId: string | null; quantity: number | null }[]
}

/** A provider customer, read back: who it belongs to (`cslug_billable` metadata), null for a foreign one. */
export type RemoteCustomer = { billableId: string | null; email: string | null }

/** What a webhook event means for the app, whatever the provider called it. */
export type BillingEvent =
  /** Read this subscription from the provider again (never trust the event's copy: events come out of order). */
  | { kind: 'subscription'; subscriptionId: string }
  | {
      kind: 'payment_succeeded'
      customerId: string
      sessionId: string
      amount: Money
      metadata: Record<string, string>
    }
  | { kind: 'invoice_paid'; customerId: string; invoiceId: string; subscriptionId: string | null; amount: Money }
  | {
      kind: 'payment_failed'
      customerId: string
      invoiceId: string
      subscriptionId: string | null
      amount: Money
      attempt: number
    }
  | { kind: 'customer_deleted'; customerId: string }
  | { kind: 'ignored' }

/**
 * A payment provider behind `Billing`. Required methods are what every provider can do; an optional one a
 * provider lacks makes `Billing` throw `BillingUnsupportedError` (`billing.unsupported`).
 */
export interface BillingDriver {
  /** `stripe`, `omise`…: stored on each customer, and the webhook inbox's source. */
  readonly name: string

  /** Create the provider's customer, with `metadata.cslug_billable`; the same billable twice gives one customer. */
  createCustomer(billableId: string, details: { email?: string; name?: string }): Promise<string>
  /** Read a customer back; null when it was deleted. */
  customer(providerId: string): Promise<RemoteCustomer | null>
  subscription(id: string): Promise<RemoteSubscription>
  subscriptions(customerId: string): Promise<RemoteSubscription[]>

  /** A hosted checkout page: `{ id, url }`. */
  checkout?(customer: Customer, options: CheckoutOptions): Promise<{ id: string; url: string }>
  /** A hosted page where the customer manages cards, plans and invoices: its URL. */
  portal?(customer: Customer, returnUrl: string): Promise<string>
  invoices?(customer: Customer, limit: number): Promise<Invoice[]>
  /** Create a subscription on the server (a saved card, no hosted page). */
  subscribe?(customer: Customer, options: SubscribeOptions): Promise<RemoteSubscription>
  /** Cancel a subscription now. */
  cancel?(subscriptionId: string): Promise<RemoteSubscription>

  /** Check a webhook request's signature. */
  verifyWebhook(header: (name: string) => string | undefined, raw: string): boolean
  /** The event's id (for exactly-once delivery) and what to store in the inbox. */
  parseWebhook(raw: string): { id: string; payload: unknown }
  /** What a stored event means (also run by `cslug webhooks:replay <driver> <event id>`). */
  translate(payload: unknown): Promise<BillingEvent>
}

/** An optional `BillingDriver` method. */
export type BillingFeature = 'checkout' | 'portal' | 'invoices' | 'subscribe' | 'cancel'
