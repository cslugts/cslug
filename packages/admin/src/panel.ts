/**
 * The panel's routes and what each one does: `admin(r, '/admin', { resources })` (guide 33). Store and update are
 * request handlers (D20): `authorize()` asks the resource's policy, `validate()` checks the fields' rules, and the
 * forms validate live through the same handlers.
 */
import type { Auth } from '@cslug/auth'
import type { Class } from '@cslug/core'
import { ForbiddenError, inject, NotFoundError } from '@cslug/core'
import type { RepositoryApi, Table } from '@cslug/database'
import { type HttpContext, type Middleware, RequestHandler, type RouteRegistrar, redirect, route } from '@cslug/http'
import { type Schema, v } from '@cslug/validation'
import { view } from '@cslug/vue'
import { tableQuery } from '@cslug/vue-components/server'
import type { Field, FieldSpec } from './field'
import type { Resource } from './resource'
import FormPage from './views/form.vue'
import IndexPage from './views/index.vue'
import ShowPage from './views/show.vue'

export type AdminOptions = {
  /** The name in the sidebar (default `Admin`). */
  brand?: string
  // biome-ignore lint/suspicious/noExplicitAny: resources of any row type
  resources: Resource<any>[]
  /** Run before every route of the panel: sign-in and a gate are yours to give (`auth()`, `can('admin.access')`). */
  middleware?: Middleware[]
}

export type Ability = 'viewAny' | 'view' | 'create' | 'update' | 'delete'

type Row = Record<string, unknown>
type Repo = RepositoryApi<Table>

const repoOf = (ctx: HttpContext, resource: Resource) => ctx.resolve(resource.repository as Class<Repo>) as Repo
const authOf = (ctx: HttpContext) => (ctx as unknown as { auth?: Auth }).auth

/**
 * May the signed-in user do this? Without a policy: yes. With one: its method, after its `before()`; a policy
 * without the method refuses (unless `before()` decided).
 */
export async function allowed(ctx: HttpContext, resource: Resource, ability: Ability, row?: Row): Promise<boolean> {
  if (!resource.policy) return true
  const auth = authOf(ctx)
  const user = auth?.userOrNull()
  if (!auth || !user) return false
  const policy = ctx.resolve(resource.policy) as Record<string, unknown>
  if (typeof policy[ability] === 'function') {
    const can = auth.can as (p: unknown, a: string, ...args: unknown[]) => Promise<boolean>
    return can.call(auth, resource.policy, ability, ...(row ? [row] : []))
  }
  if (typeof policy.before === 'function')
    return (
      (await (policy.before as (...a: unknown[]) => unknown).call(policy, user, ability, ...(row ? [row] : []))) ===
      true
    )
  return false
}

async function authorize(ctx: HttpContext, resource: Resource, ability: Ability, row?: Row): Promise<void> {
  if (!(await allowed(ctx, resource, ability, row))) throw new ForbiddenError()
}

const primaryKey = (ctx: HttpContext, resource: Resource) => repoOf(ctx, resource).table.primaryKey

async function find(ctx: HttpContext, resource: Resource): Promise<Row> {
  const row = await repoOf(ctx, resource).find(ctx.params.id)
  if (!row) throw new NotFoundError(`${resource.singular} not found`)
  return row as Row
}

/** The schema of a form: each editable field's rules; `unique()` checked against the other rows. */
export function formSchema(ctx: HttpContext, resource: Resource, mode: 'create' | 'update'): Schema {
  const shape: Record<string, Schema> = {}
  for (const f of resource.fields as Field[]) {
    if (!f.editable(mode)) continue
    let s = f.inputSchema()
    if (f.isUnique) {
      const repo = repoOf(ctx, resource)
      const key = repo.table.primaryKey
      s = s.refineAsync(
        async (value) => {
          if (value === undefined || value === null || value === '') return true
          const found = (await repo.findBy({ [f.name]: value } as never)) as Row | null
          return !found || (mode === 'update' && String(found[key]) === String(ctx.params.id))
        },
        { message: `This ${f.title.toLowerCase()} is already taken.` },
      )
    }
    if (f.type === 'json')
      s = s.refineAsync(
        async (value) => {
          if (value === undefined || value === null || value === '') return true
          try {
            JSON.parse(String(value))
            return true
          } catch {
            return false
          }
        },
        { message: 'Must be valid JSON.' },
      )
    shape[f.name] = s
  }
  return v.object(shape)
}

/** Form input → column values (minor units as bigint, JSON parsed, cleared nullable fields as null). */
export function toRow(resource: Resource, mode: 'create' | 'update', input: Row): Row {
  const out: Row = {}
  for (const f of resource.fields as Field[]) {
    if (!f.editable(mode)) continue
    let value = input[f.name]
    if (value === undefined || value === '') {
      if (f.isNullable && mode === 'update') out[f.name] = null
      continue
    }
    if (f.type === 'money') value = BigInt(value as number)
    if (f.type === 'json') value = JSON.parse(String(value))
    out[f.name] = value
  }
  return out
}

/** A row's value as a form gives it to its control (strings and numbers: it crosses to the browser). */
export function formValue(f: Field, value: unknown): unknown {
  if (value === null || value === undefined) return f.type === 'boolean' ? false : ''
  if (f.type === 'money')
    return typeof value === 'object' ? Number((value as { amount: bigint }).amount) : Number(value)
  if (f.type === 'datetime') {
    const d = value instanceof Date ? value : new Date(String(value))
    return Number.isNaN(d.getTime())
      ? ''
      : new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  }
  if (f.type === 'json') return JSON.stringify(value, null, 2)
  if (typeof value === 'bigint') return String(value)
  return value
}

/** What every page of the panel shows around itself. */
type Chrome = { brand: string; nav: { label: string; href: string; icon?: string; group?: string }[] }

async function chrome(ctx: HttpContext, options: AdminOptions): Promise<Chrome> {
  const nav: Chrome['nav'] = []
  for (const res of options.resources)
    if (await allowed(ctx, res, 'viewAny'))
      nav.push({ label: res.label, href: route(`admin.${res.slug}.index`), icon: res.icon, group: res.group })
  return { brand: options.brand ?? 'Admin', nav }
}

const specs = (resource: Resource, place: 'index' | 'detail' | 'create' | 'update') =>
  (resource.fields as Field[])
    .filter((f) => (place === 'create' || place === 'update' ? f.editable(place) : f.shownOn(place)))
    .map((f) => f.spec())

const titleOf = (resource: Resource, row: Row, key: string) =>
  resource.title ? resource.title(row) : `${resource.singular} ${String(row[key])}`

/** Display values of a row for the list or the detail page: computed fields and formatters applied. */
function displayRow(resource: Resource, row: Row, place: 'index' | 'detail'): Row {
  const out: Row = { ...row }
  for (const f of resource.fields as Field[]) {
    if (!f.shownOn(place)) continue
    const value = f.valueOf(row)
    out[f.name] = f.formatter ? f.formatter(value, row) : value
  }
  return out
}

/** The panel's routes, under `prefix`, named `admin.<slug>.<action>`. */
export function admin(r: RouteRegistrar, prefix: string, options: AdminOptions): void {
  const resources = options.resources
  if (!resources.length) throw new Error('admin(): give it at least one resource')
  r.group({ prefix, middleware: options.middleware ?? [], as: 'admin' }, (r) => {
    r.get('/', async (ctx) => {
      for (const res of resources)
        if (await allowed(ctx, res, 'viewAny')) return redirect().route(`admin.${res.slug}.index`)
      throw new ForbiddenError()
    }).name('home')

    for (const res of resources as Resource[]) {
      const name = (action: string) => `admin.${res.slug}.${action}`

      r.get(`/${res.slug}`, async (ctx) => {
        await authorize(ctx, res, 'viewAny')
        const repo = repoOf(ctx, res)
        const fields = res.fields as Field[]
        const columns = repo.table.columns as Record<string, unknown>
        const search = (res.search as string[] | undefined) ?? fields.filter((f) => f.isSearchable).map((f) => f.name)
        const sortable = fields.filter((f) => f.isSortable && f.name in columns).map((f) => f.name)
        const table = await tableQuery(repo, ctx.request, {
          search,
          sortable,
          defaultSort: res.defaultSort ?? ('createdAt' in columns ? '-createdAt' : undefined),
          perPage: res.perPage ?? 25,
        })
        const key = repo.table.primaryKey
        const rows = []
        for (const row of table.rows as Row[]) {
          const [canView, canUpdate, canDelete] = await Promise.all([
            allowed(ctx, res, 'view', row),
            allowed(ctx, res, 'update', row),
            allowed(ctx, res, 'delete', row),
          ])
          rows.push({
            ...displayRow(res, row, 'index'),
            __key: String(row[key]),
            __can: { view: canView, update: canUpdate, delete: canDelete },
          })
        }
        return view(IndexPage, {
          ...(await chrome(ctx, options)),
          resource: { slug: res.slug, label: res.label, singular: res.singular },
          fields: specs(res, 'index'),
          table: { ...table, rows },
          canCreate: await allowed(ctx, res, 'create'),
        })
      }).name(`${res.slug}.index`)

      r.get(`/${res.slug}/create`, async (ctx) => {
        await authorize(ctx, res, 'create')
        const values: Row = {}
        for (const f of res.fields as Field[]) if (f.editable('create')) values[f.name] = formValue(f, f.defaultValue)
        return view(FormPage, {
          ...(await chrome(ctx, options)),
          resource: { slug: res.slug, label: res.label, singular: res.singular },
          title: `New ${res.singular.toLowerCase()}`,
          fields: specs(res, 'create'),
          values,
          action: route(name('store')),
          method: 'post',
          cancel: route(name('index')),
        })
      }).name(`${res.slug}.create`)

      r.post(`/${res.slug}`, storeHandler(res)).name(`${res.slug}.store`)

      r.get(`/${res.slug}/:id`, async (ctx) => {
        const row = await find(ctx, res)
        await authorize(ctx, res, 'view', row)
        const key = primaryKey(ctx, res)
        return view(ShowPage, {
          ...(await chrome(ctx, options)),
          resource: { slug: res.slug, label: res.label, singular: res.singular },
          title: titleOf(res, row, key),
          id: String(row[key]),
          fields: specs(res, 'detail'),
          row: displayRow(res, row, 'detail'),
          canUpdate: await allowed(ctx, res, 'update', row),
          canDelete: await allowed(ctx, res, 'delete', row),
        })
      }).name(`${res.slug}.show`)

      r.get(`/${res.slug}/:id/edit`, async (ctx) => {
        const row = await find(ctx, res)
        await authorize(ctx, res, 'update', row)
        const key = primaryKey(ctx, res)
        const values: Row = {}
        for (const f of res.fields as Field[]) if (f.editable('update')) values[f.name] = formValue(f, row[f.name])
        return view(FormPage, {
          ...(await chrome(ctx, options)),
          resource: { slug: res.slug, label: res.label, singular: res.singular },
          title: `Edit ${titleOf(res, row, key)}`,
          fields: specs(res, 'update'),
          values,
          action: route(name('update'), { id: row[key] }),
          method: 'put',
          cancel: route(name('show'), { id: row[key] }),
        })
      }).name(`${res.slug}.edit`)

      r.put(`/${res.slug}/:id`, updateHandler(res)).name(`${res.slug}.update`)

      r.delete(`/${res.slug}/:id`, async (ctx) => {
        const row = await find(ctx, res)
        await authorize(ctx, res, 'delete', row)
        await repoOf(ctx, res).delete(ctx.params.id)
        return redirect().route(name('index')).with('success', `${res.singular} deleted.`)
      }).name(`${res.slug}.destroy`)
    }
  })
}

function storeHandler(res: Resource) {
  @inject()
  class StoreRecord extends RequestHandler<Row> {
    authorize(ctx: HttpContext) {
      return allowed(ctx, res, 'create')
    }
    validate(ctx: HttpContext) {
      return ctx.request.validate(formSchema(ctx, res, 'create')) as Promise<Row>
    }
    async handle(ctx: HttpContext, input: Row) {
      const row = (await repoOf(ctx, res).create(toRow(res, 'create', input) as never)) as Row
      return redirect()
        .route(`admin.${res.slug}.show`, { id: row[primaryKey(ctx, res)] })
        .with('success', `${res.singular} created.`)
    }
  }
  return StoreRecord
}

function updateHandler(res: Resource) {
  @inject()
  class UpdateRecord extends RequestHandler<Row> {
    async authorize(ctx: HttpContext) {
      return allowed(ctx, res, 'update', await find(ctx, res))
    }
    validate(ctx: HttpContext) {
      return ctx.request.validate(formSchema(ctx, res, 'update')) as Promise<Row>
    }
    async handle(ctx: HttpContext, input: Row) {
      await repoOf(ctx, res).update(ctx.params.id, toRow(res, 'update', input))
      return redirect().route(`admin.${res.slug}.show`, { id: ctx.params.id }).with('success', `${res.singular} saved.`)
    }
  }
  return UpdateRecord
}

export type { FieldSpec }
