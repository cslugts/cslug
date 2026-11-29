/** An in-memory Stripe behind fetch: customers (idempotent), Checkout and portal sessions, subscriptions, invoices. */
type Obj = Record<string, unknown> & { id: string }

export class StripeMock {
  customers = new Map<string, Obj>()
  subscriptions = new Map<string, Obj>()
  invoices: Obj[] = []
  sessions: { path: string; params: URLSearchParams }[] = []
  calls: { method: string; path: string }[] = []
  private keys = new Map<string, Obj>()
  private n = 0
  private real = globalThis.fetch

  install(base = 'https://stripe.test') {
    globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
      if (url.origin !== base) return this.real(input, init)
      const method = init.method ?? 'GET'
      const params = new URLSearchParams(method === 'POST' ? String(init.body ?? '') : url.search)
      const key = new Headers(init.headers).get('idempotency-key') ?? undefined
      this.calls.push({ method, path: url.pathname })
      return this.route(method, url.pathname, params, key)
    }) as typeof fetch
    return this
  }

  uninstall() {
    globalThis.fetch = this.real
  }

  private id(prefix: string) {
    return `${prefix}_${++this.n}`
  }

  private route(method: string, path: string, p: URLSearchParams, key?: string): Response {
    if (method === 'POST' && path === '/v1/customers') {
      if (key && this.keys.has(key)) return Response.json(this.keys.get(key))
      const c: Obj = {
        id: this.id('cus'),
        object: 'customer',
        email: p.get('email'),
        metadata: { cslug_billable: p.get('metadata[cslug_billable]') },
      }
      this.customers.set(c.id, c)
      if (key) this.keys.set(key, c)
      return Response.json(c)
    }
    const customer = path.match(/^\/v1\/customers\/(.+)$/)
    if (method === 'GET' && customer) {
      const c = this.customers.get(customer[1] as string)
      return c
        ? Response.json(c)
        : Response.json(
            { error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such customer' } },
            { status: 404 },
          )
    }
    if (method === 'POST' && (path === '/v1/checkout/sessions' || path === '/v1/billing_portal/sessions')) {
      this.sessions.push({ path, params: p })
      const id = this.id(path.includes('checkout') ? 'cs' : 'bps')
      return Response.json({ id, url: `https://checkout.stripe.test/${id}` })
    }
    const sub = path.match(/^\/v1\/subscriptions\/(.+)$/)
    if (method === 'GET' && sub) {
      const s = this.subscriptions.get(sub[1] as string)
      return s ? Response.json(s) : Response.json({ error: { message: 'No such subscription' } }, { status: 404 })
    }
    if (method === 'GET' && path === '/v1/subscriptions')
      return Response.json({
        data: [...this.subscriptions.values()].filter((s) => s.customer === p.get('customer')),
        has_more: false,
      })
    if (method === 'GET' && path === '/v1/invoices')
      return Response.json({ data: this.invoices.filter((i) => i.customer === p.get('customer')), has_more: false })
    return Response.json({ error: { message: `mock: no route ${method} ${path}` } }, { status: 404 })
  }

  /** A subscription as Stripe returns it (2025 API: the period end on the item). */
  subscription(
    customer: string,
    fields: Partial<{
      id: string
      status: string
      price: string
      product: string
      quantity: number
      trial_end: number | null
      cancel_at_period_end: boolean
      ended_at: number | null
      name: string
      period_end: number
    }> = {},
  ): Obj {
    const s: Obj = {
      id: fields.id ?? this.id('sub'),
      object: 'subscription',
      customer,
      status: fields.status ?? 'active',
      metadata: fields.name ? { cslug_subscription: fields.name } : {},
      trial_end: fields.trial_end ?? null,
      cancel_at_period_end: fields.cancel_at_period_end ?? false,
      cancel_at: null,
      ended_at: fields.ended_at ?? null,
      items: {
        data: [
          {
            id: this.id('si'),
            quantity: fields.quantity ?? 1,
            current_period_end: fields.period_end ?? Math.floor(Date.now() / 1000) + 30 * 86400,
            price: { id: fields.price ?? 'price_pro', product: fields.product ?? 'prod_pro' },
          },
        ],
      },
    }
    this.subscriptions.set(s.id, s)
    return s
  }
}
