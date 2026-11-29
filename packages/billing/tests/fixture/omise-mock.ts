/** An in-memory Omise behind fetch: customers, cards (tokens), charges, schedules, events. */
type Obj = Record<string, unknown> & { id: string }

/** Tokens the mock understands: any `tokn_…` saves a card; these two make it fail. */
export const DECLINED = 'tokn_test_declined'
export const INVALID = 'tokn_test_invalid'

export class OmiseMock {
  customers = new Map<string, Obj & { card?: string }>()
  charges: Obj[] = []
  schedules = new Map<string, Obj>()
  events = new Map<string, Obj>()
  calls: { method: string; path: string; params: URLSearchParams; auth: string | null; version: string | null }[] = []
  private n = 0
  private real = globalThis.fetch

  constructor(private readonly now: () => Date = () => new Date()) {}

  install(base = 'https://omise.test') {
    globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
      if (url.origin !== base) return this.real(input, init)
      const method = init.method ?? 'GET'
      const params = new URLSearchParams(method === 'POST' || method === 'PATCH' ? String(init.body ?? '') : url.search)
      const headers = new Headers(init.headers)
      this.calls.push({
        method,
        path: url.pathname,
        params,
        auth: headers.get('authorization'),
        version: headers.get('omise-version'),
      })
      return this.route(method, url.pathname, params)
    }) as typeof fetch
    return this
  }

  uninstall() {
    globalThis.fetch = this.real
  }

  id(prefix: string) {
    return `${prefix}_test_${++this.n}`
  }

  /** An event Omise would send (stored, so `GET /events/:id` finds it). */
  event(key: string, data: Obj): Obj {
    const e = { object: 'event', id: this.id('evnt'), key, data, created_at: this.now().toISOString() }
    this.events.set(e.id, e)
    return e
  }

  private error(status: number, code: string, message: string) {
    return Response.json({ object: 'error', location: 'https://www.omise.co/api-errors', code, message }, { status })
  }

  private route(method: string, path: string, p: URLSearchParams): Response {
    if (method === 'POST' && path === '/customers') {
      const c = {
        object: 'customer',
        id: this.id('cust'),
        email: p.get('email'),
        description: p.get('description'),
        metadata: { cslug_billable: p.get('metadata[cslug_billable]') },
        deleted: false,
      }
      this.customers.set(c.id, c)
      return Response.json(c)
    }
    const schedulesOf = path.match(/^\/customers\/([^/]+)\/schedules$/)
    if (method === 'GET' && schedulesOf) {
      const data = [...this.schedules.values()].filter(
        (s) => (s.charge as { customer: string }).customer === schedulesOf[1],
      )
      return Response.json({ object: 'list', data, total: data.length, offset: 0, limit: 100 })
    }
    const customer = path.match(/^\/customers\/([^/]+)$/)
    if (customer) {
      const c = this.customers.get(customer[1] as string)
      if (!c) return this.error(404, 'not_found', `customer ${customer[1]} was not found`)
      if (method === 'PATCH') {
        if (p.get('card') === INVALID) return this.error(400, 'invalid_card', 'token was not found')
        c.card = p.get('card') ?? c.card
      }
      return Response.json(c)
    }
    if (method === 'POST' && path === '/charges') {
      const c = this.customers.get(p.get('customer') ?? '')
      const declined = c?.card === DECLINED
      const charge = {
        object: 'charge',
        id: this.id('chrg'),
        amount: Number(p.get('amount')),
        currency: p.get('currency')?.toLowerCase(),
        customer: p.get('customer'),
        description: p.get('description'),
        metadata: Object.fromEntries(
          [...p].filter(([k]) => k.startsWith('metadata[')).map(([k, v]) => [k.slice(9, -1), v]),
        ),
        schedule: null,
        status: declined ? 'failed' : 'successful',
        paid: !declined,
        failure_code: declined ? 'insufficient_fund' : null,
        failure_message: declined ? 'insufficient funds in the account or the card has reached the credit limit' : null,
      }
      this.charges.push(charge)
      return Response.json(charge)
    }
    if (method === 'POST' && path === '/schedules') {
      const s = {
        object: 'schedule',
        id: this.id('schd'),
        status: 'active',
        active: true,
        deleted: false,
        every: Number(p.get('every')),
        period: p.get('period'),
        on: Object.fromEntries([...p].filter(([k]) => k.startsWith('on['))),
        start_on: p.get('start_date'),
        end_on: p.get('end_date'),
        ended_at: null,
        next_occurrences_on: [p.get('start_date')],
        charge: {
          object: 'scheduled_charge',
          id: this.id('rchg'),
          customer: p.get('charge[customer]'),
          amount: Number(p.get('charge[amount]')),
          currency: p.get('charge[currency]'),
          description: p.get('charge[description]'),
        },
      }
      this.schedules.set(s.id, s)
      return Response.json(s)
    }
    const schedule = path.match(/^\/schedules\/([^/]+)$/)
    if (schedule) {
      const s = this.schedules.get(schedule[1] as string)
      if (!s) return this.error(404, 'not_found', `schedule ${schedule[1]} was not found`)
      if (method === 'DELETE') {
        Object.assign(s, {
          status: 'deleted',
          deleted: true,
          active: false,
          ended_at: this.now().toISOString(),
          next_occurrences_on: [],
        })
      }
      return Response.json(s)
    }
    const event = path.match(/^\/events\/([^/]+)$/)
    if (method === 'GET' && event) {
      const e = this.events.get(event[1] as string)
      return e ? Response.json(e) : this.error(404, 'not_found', `event ${event[1]} was not found`)
    }
    return this.error(404, 'not_found', `${method} ${path}`)
  }
}
