import { BillingError } from '../../errors'

export const DEFAULT_OMISE_VERSION = '2019-05-29'

type Params = Record<string, unknown>

/** Omise's form encoding: nested objects as `a[b]=…`, arrays as `a[]=…`, `undefined` and `null` left out. */
export function omiseForm(params: Params, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    const name = prefix ? `${prefix}[${key}]` : key
    if (Array.isArray(value)) for (const item of value) out.append(`${name}[]`, String(item))
    else if (typeof value === 'object') omiseForm(value as Params, name, out)
    else out.append(name, String(value))
  }
  return out
}

export type OmiseObject = Record<string, unknown> & { id: string; object?: string }

/** A small Omise client on `fetch`: Basic auth with the secret key, form-encoded bodies, a pinned version. */
export class OmiseClient {
  constructor(private readonly options: { secret?: string; apiVersion?: string; baseUrl?: string }) {}

  private get secret(): string {
    if (!this.options.secret)
      throw new BillingError('billing.not_configured', 'Set omise.secret in config/billing.ts (OMISE_SECRET_KEY)', 500)
    return this.options.secret
  }

  async request<T = OmiseObject>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    params: Params = {},
  ): Promise<T> {
    const base = (this.options.baseUrl ?? 'https://api.omise.co').replace(/\/+$/, '')
    const form = omiseForm(params)
    const url = new URL(`${base}${path}`)
    const hasBody = method === 'POST' || method === 'PATCH'
    if (!hasBody) for (const [k, v] of form) url.searchParams.append(k, v)
    const headers: Record<string, string> = {
      authorization: `Basic ${btoa(`${this.secret}:`)}`,
      'omise-version': this.options.apiVersion ?? DEFAULT_OMISE_VERSION,
      accept: 'application/json',
    }
    if (hasBody) headers['content-type'] = 'application/x-www-form-urlencoded'
    let res: Response
    try {
      res = await fetch(url, { method, headers, body: hasBody ? form : undefined })
    } catch (cause) {
      throw new BillingError('billing.unreachable', 'Could not reach Omise', 502, {}, { cause })
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok || data.object === 'error') {
      const code = typeof data.code === 'string' ? data.code : undefined
      // request errors (bad token, not found) are the caller's to show; the rest is Omise or the network
      const status = [400, 402, 404, 422].includes(res.status) ? 400 : 502
      throw new BillingError(
        code ? `billing.${code}` : 'billing.provider_error',
        `Omise: ${typeof data.message === 'string' ? data.message : `status ${res.status}`}`,
        status,
        { type: 'omise', code },
      )
    }
    return data as T
  }

  get<T = OmiseObject>(path: string, params?: Params): Promise<T> {
    return this.request<T>('GET', path, params)
  }

  post<T = OmiseObject>(path: string, params?: Params): Promise<T> {
    return this.request<T>('POST', path, params)
  }

  patch<T = OmiseObject>(path: string, params?: Params): Promise<T> {
    return this.request<T>('PATCH', path, params)
  }

  delete<T = OmiseObject>(path: string): Promise<T> {
    return this.request<T>('DELETE', path)
  }

  /** Every object of a list endpoint, page after page (`offset`). */
  async list<T extends OmiseObject = OmiseObject>(path: string, params: Params = {}, max = 1000): Promise<T[]> {
    const all: T[] = []
    for (;;) {
      const page = await this.get<{ data: T[]; total: number }>(path, { limit: 100, ...params, offset: all.length })
      all.push(...page.data)
      if (!page.data.length || all.length >= page.total || all.length >= max) return all.slice(0, max)
    }
  }
}
