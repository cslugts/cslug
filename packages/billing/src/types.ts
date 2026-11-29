/** `config/billing.ts`. */
export type BillingConfig = {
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
  /** Where Stripe posts its events (default `/billing/webhook`); false: no route. */
  webhookPath?: string | false
  /** Where `subscribed()` sends someone without a subscription (default `/billing`). */
  redirect?: string
  /** Which fields of a billable hold its email and name (default `email`, `name`). */
  billable?: { email?: string; name?: string }
}

/** Anything that pays: a user, a team. Only `id` is required; `email` and `name` are read when present. */
export type Billable = { id: unknown }

/** An invoice, read from Stripe. */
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
