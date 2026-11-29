import { Application, inject, Logger } from '@cslug/core'
import { Database, DatabaseProvider, Repository, sql } from '@cslug/database'
import { HttpKernel, HttpProvider, type MiddlewareFn, Router } from '@cslug/http'
import { session } from '@cslug/http/middleware'
import { v } from '@cslug/validation'
import { registerVueLoader, VueProvider } from '@cslug/vue'
import { SQL } from 'bun'
import { products, suppliers } from './fixture/app/tables/product-table'

export const FIXTURE = `${import.meta.dir}/fixture`
registerVueLoader(FIXTURE)
const { action, admin, dashboard, defineResource, field, filter, metric } = await import('../src')

export { dashboard, metric }

/** Stands in for a queued job: records what `queue()` dispatched. */
export const ExportProductsJob = {
  dispatched: [] as unknown[],
  dispatch(payload: unknown) {
    ExportProductsJob.dispatched.push(payload)
  },
}

@inject()
export class ProductRepository extends Repository(products) {}

@inject()
export class SupplierRepository extends Repository(suppliers) {}

type Product = { id: string; name: string; active: boolean; category: string }
type User = { id: string; role: 'admin' | 'staff' }

/** Staff may see and edit active products; nobody deletes (no method); admins may do everything (before). */
@inject()
export class ProductPolicy {
  before(user: User) {
    if (user.role === 'admin') return true
  }
  viewAny() {
    return true
  }
  view() {
    return true
  }
  create() {
    return false
  }
  update(_user: User, product: Product) {
    return product.active
  }
  /** The action of that name: staff may discount books only. */
  discount(_user: User, product: Product) {
    return product.category === 'books'
  }
}

const fields = () => [
  field.id(),
  field.text('name').sortable().searchable().rules(v.string().trim().min(2)),
  field.text('sku').unique(),
  field.money('price', { currency: 'EUR' }).sortable(),
  field.boolean('active'),
  field.select('category', { tools: 'Tools', books: 'Books' }),
  field.textarea('notes').nullable().hideFromIndex(),
  field.belongsTo('supplierId', () => Suppliers).nullable(),
  field.datetime('createdAt').readonly().onlyOnIndex(),
]

const actions = () => [
  action('activate', { label: 'Activate' }).handle(async (rows, { repo }) => {
    for (const row of rows) await (repo as ProductRepository).update((row as Product).id, { active: true })
    return `Activated ${rows.length}.`
  }),
  action('discount', { label: 'Discount', confirm: 'Lower the price?', variant: 'danger' })
    .fields([field.number('percent').rules(v.coerce.int().min(1).max(90))])
    .handle(async (rows, { repo, input }) => {
      for (const row of rows) {
        const p = row as unknown as { id: string; price: bigint }
        await (repo as ProductRepository).update(p.id, {
          price: (p.price * BigInt(100 - (input.percent as number))) / 100n,
        })
      }
    }),
  action('export', { label: 'Export' }).queue(ExportProductsJob),
]

export const Products = defineResource(ProductRepository, {
  title: (p) => p.name,
  icon: 'package',
  group: 'Shop',
  fields: fields(),
  filters: [
    filter.select('category'),
    filter.boolean('active'),
    filter.dateRange('createdAt'),
    filter.custom('pricey', { label: 'Pricey' }, (q) => q.whereSql(sql`price >= 2000`)),
    filter.belongsTo('supplierId'),
  ],
  views: [{ name: 'Inactive', filters: { active: 'false' } }],
  actions: actions(),
  metrics: [
    metric.value('Active products', {
      count: true,
      where: (t) => sql`${(t.c as Record<string, unknown>).active} = true`,
    }),
  ],
})
export const Suppliers = defineResource(SupplierRepository, {
  title: (s) => s.name,
  fields: [
    field.id(),
    field.text('name').searchable(),
    field.hasMany(() => Products, { foreignKey: 'supplierId', label: 'Products' }),
  ],
})

export const GuardedProducts = defineResource(ProductRepository, {
  slug: 'guarded',
  policy: ProductPolicy,
  fields: fields(),
  actions: actions(),
})

/** `x-user: admin|staff` stands in for @cslug/auth's signed-in user (with `can()` calling the policy). */
const fakeAuth: MiddlewareFn = async (ctx, next) => {
  const role = ctx.request.header('x-user') as User['role'] | undefined
  const user = role ? { id: `u-${role}`, role } : null
  ;(ctx as unknown as { auth: unknown }).auth = {
    userOrNull: () => user,
    async can(Policy: new () => Record<string, (...a: unknown[]) => unknown>, ability: string, ...args: unknown[]) {
      const p = new Policy()
      const decided = p.before?.(user, ability, ...args)
      if (decided === true || decided === false) return decided
      return p[ability]?.(user, ...args) === true
    },
  }
  return next()
}

/** The fixture app: a throwaway database with the products table, the panel at /admin. */
export async function adminApp(options: { dashboards?: Parameters<typeof admin>[2]['dashboards'] } = {}) {
  const url = process.env.DATABASE_URL as string
  const name = `cslug_admin_${process.pid}_${Math.random().toString(36).slice(2, 8)}`
  const pg = new SQL(Object.assign(new URL(url), { pathname: '/postgres' }).toString(), { max: 1 })
  await pg.unsafe(`create database "${name}"`)
  const app = new Application({
    root: FIXTURE,
    configs: {
      app: { env: 'test', key: 'k'.repeat(32), url: 'https://example.test' },
      database: { url: Object.assign(new URL(url), { pathname: `/${name}` }).toString() },
    },
  })
  app.useProviders([DatabaseProvider, VueProvider, HttpProvider])
  app.singleton(Logger, () => Logger.null())
  await app.start()
  await app.resolve(Database).exec(sql`create table admin_products (id uuid primary key, name text not null,
    sku text not null unique, price bigint not null, active boolean not null default true, category text not null,
    notes text, supplier_id uuid, password_hash text, created_at timestamptz not null default now(), updated_at timestamptz not null default now())`)
  await app.resolve(Database).exec(sql`create table admin_suppliers (id uuid primary key, name text not null)`)
  app.resolve(Router).load((r) => {
    r.group({ middleware: [session(), fakeAuth] }, (r) => {
      admin(r, '/admin', { brand: 'Shop admin', resources: [Products, GuardedProducts, Suppliers], ...options })
    })
  })
  const kernel = app.resolve(HttpKernel)
  kernel.compile()
  let cookie = ''
  const call = async (path: string, init: RequestInit & { form?: Record<string, string> } = {}) => {
    const headers = new Headers(init.headers)
    if (cookie) headers.set('cookie', cookie)
    let body = init.body
    if (init.form) {
      headers.set('content-type', 'application/x-www-form-urlencoded')
      if (!headers.has('referer')) headers.set('referer', 'https://example.test/admin')
      body = new URLSearchParams(init.form)
    }
    const res = await kernel.handle(new Request(`https://example.test${path}`, { ...init, headers, body }), {
      ip: '127.0.0.1',
    })
    const set = res.headers.getSetCookie()[0]?.split(';')[0]
    if (set) cookie = set
    return res
  }
  return {
    app,
    call,
    repo: () => app.resolve(ProductRepository),
    suppliers: () => app.resolve(SupplierRepository),
    drop: async () => {
      await app.shutdown()
      await pg.unsafe(`drop database if exists "${name}" with (force)`)
      await pg.close()
    },
  }
}
