import type { BillingDriver } from './driver'

/** `config/billing.ts`. */
export type BillingConfig = {
  /** The payment provider (default `stripe`), or a driver of your own. One per app. */
  driver?: 'stripe' | 'omise' | BillingDriver
  stripe?: {
    /** The secret key (`sk_test_…` / `sk_live_…`), or a restricted key. */
    secret?: string
    /** The webhook endpoint's signing secret (`whsec_…`); a list while rotating. */
    webhookSecret?: string | string[]
    /** The Stripe API version the app is written against (sent as `Stripe-Version`). */
    apiVersion?: string
    /** Default `https://api.stripe.com` (tests point it at a mock). */
    baseUrl?: string
  }
  omise?: {
    /** The secret key (`skey_test_…` / `skey_…`). */
    secret?: string
    /** The webhook secret from the Omise dashboard (base64, as shown); a list while rotating. */
    webhookSecret?: string | string[]
    /** Sent as `Omise-Version` (default `2019-05-29`). */
    apiVersion?: string
    /** Default `https://api.omise.co` (tests point it at a mock). */
    baseUrl?: string
    /** Omise has no prices: the plans `subscribe({ plan })` can use, by the key stored as the price id. */
    plans?: Record<string, OmisePlan>
  }
  /** Where the provider posts its events (default `/billing/webhook`); false: no route. */
  webhookPath?: string | false
  /** Where `subscribed()` sends someone without a subscription (default `/billing`). */
  redirect?: string
  /** Which fields of a billable hold its email and name (default `email`, `name`). */
  billable?: { email?: string; name?: string }
}

/** Anything that pays: a user, a team. Only `id` is required; `email` and `name` are read when present. */
export type Billable = { id: unknown }

/** The provider's customer for a billable (`cslug_billing_customers`). */
export type Customer = { id: string; billableId: string; provider: string; providerId: string; email: string | null }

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
  /** Stripe only: any other Checkout Session parameter, as Stripe names it (`automatic_tax`, `locale`…). */
  stripe?: Record<string, unknown>
}

/** An invoice, read from the provider. */
export type Invoice = {
  id: string
  number: string | null
  status: string
  total: import('@cslug/core').Money
  date: Date
  hostedUrl: string | null
  pdfUrl: string | null
  subscriptionId: string | null
}

/** An Omise plan: charge `amount` (minor units) every `every` `period`s. */
export type OmisePlan = {
  amount: bigint | number
  /** ISO 4217 (`THB`, `SGD`, `JPY`…). */
  currency: string
  period: 'day' | 'week' | 'month'
  /** Default 1. */
  every?: number
  /** Shown on the customer's statement and in the Omise dashboard (default: the plan key). */
  description?: string
}

/** `billing.subscribe()`: a subscription created on the server, for providers without hosted checkout. */
export type SubscribeOptions = {
  /** A card token from the provider's browser library (Omise.js: `tokn_…`), saved on the customer. */
  token?: string
  /** The plan (Omise: a key of `omise.plans`). */
  plan: string
  /** The subscription's name in the app (default `default`). */
  subscription?: string
  /** No charge until then; the first charge is on the day the trial ends. */
  trialDays?: number
}
