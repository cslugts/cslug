import { BillingError } from '../../errors'

export const DEFAULT_API_VERSION = '2025-06-30.basil'

type Params = Record<string, unknown>

/**
 * Stripe's form encoding: nested objects and arrays as `a[b][0][c]=…`, booleans as `true` / `false`, `null` as an
 * empty value (unset), `undefined` left out.
 */
export function stripeForm(params: Params, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue
    const name = prefix ? `${prefix}[${key}]` : key
    if (value === null) out.append(name, '')
    else if (Array.isArray(value))
      value.forEach((item, i) => {
        if (item !== null && typeof item === 'object') stripeForm(item as Params, `${name}[${i}]`, out)
        else out.append(`${name}[${i}]`, String(item))
      })
    else if (value instanceof Date) out.append(name, String(Math.floor(value.getTime() / 1000)))
    else if (typeof value === 'object') stripeForm(value as Params, name, out)
    else out.append(name, String(value))
  }
  return out
}

export type StripeObject = Record<string, unknown> & { id: string; object?: string }

/** A small Stripe client on `fetch`: form-encoded requests, a pinned API version, idempotency keys, typed errors. */
export class StripeClient {
  constructor(private readonly options: { secret?: string; apiVersion?: string; baseUrl?: string }) {}

  private get secret(): string {
    if (!this.options.secret)
      throw new BillingError('billing.not_configured', 'Set stripe.secret in config/billing.ts (STRIPE_SECRET)', 500)
    return this.options.secret
  }

  async request<T = StripeObject>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    params: Params = {},
    options: { idempotencyKey?: string } = {},
  ): Promise<T> {
    const base = (this.options.baseUrl ?? 'https://api.stripe.com').replace(/\/+$/, '')
    const form = stripeForm(params)
    const url = new URL(`${base}${path}`)
    if (method !== 'POST') for (const [k, v] of form) url.searchParams.append(k, v)
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.secret}`,
      'stripe-version': this.options.apiVersion ?? DEFAULT_API_VERSION,
      accept: 'application/json',
    }
    if (method === 'POST') {
      headers['content-type'] = 'application/x-www-form-urlencoded'
      headers['idempotency-key'] = options.idempotencyKey ?? Bun.randomUUIDv7()
    }
    let res: Response
    try {
      res = await fetch(url, { method, headers, body: method === 'POST' ? form : undefined })
    } catch (cause) {
      throw new BillingError('billing.unreachable', 'Could not reach Stripe', 502, {}, { cause })
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok) {
      const error = (data.error ?? {}) as { type?: string; code?: string; message?: string; param?: string }
      // card and request errors are the caller's to show; the rest is Stripe or the network
      const status = res.status === 402 || res.status === 400 || res.status === 404 ? 400 : 502
      throw new BillingError(
        error.code ? `billing.${error.code}` : 'billing.provider_error',
        `Stripe: ${error.message ?? `status ${res.status}`}`,
        status,
        { type: error.type, code: error.code, param: error.param },
      )
    }
    return data as T
  }

  get<T = StripeObject>(path: string, params?: Params): Promise<T> {
    return this.request<T>('GET', path, params)
  }

  post<T = StripeObject>(path: string, params?: Params, options?: { idempotencyKey?: string }): Promise<T> {
    return this.request<T>('POST', path, params, options)
  }

  /** Every object of a list endpoint, page after page (`starting_after`). */
  async list<T extends StripeObject = StripeObject>(path: string, params: Params = {}, max = 1000): Promise<T[]> {
    const all: T[] = []
    let after: string | undefined
    for (;;) {
      const page = await this.get<{ data: T[]; has_more: boolean }>(path, {
        limit: 100,
        ...params,
        ...(after ? { starting_after: after } : {}),
      })
      all.push(...page.data)
      if (!page.has_more || !page.data.length || all.length >= max) return all.slice(0, max)
      after = page.data[page.data.length - 1]?.id
    }
  }
}
