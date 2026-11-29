/**
 * The panel's routes and what each one does: `admin(r, '/admin', { resources })` (guide 33). Store and update are
 * request handlers (D20): `authorize()` asks the resource's policy, `validate()` checks the fields' rules, and the
 * forms validate live through the same handlers.
 */

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Auth } from '@cslug/auth'
import type { Class } from '@cslug/core'
import { ForbiddenError, inject, NotFoundError } from '@cslug/core'
import { inList, type Query, type RepositoryApi, type Table } from '@cslug/database'
import { type HttpContext, type Middleware, RequestHandler, type RouteRegistrar, redirect, route } from '@cslug/http'
import { type Schema, v } from '@cslug/validation'
import { view } from '@cslug/vue'
import { tableQuery } from '@cslug/vue-components/server'
import type { Component } from 'vue'
import type { Action } from './actions'
import type { Field, FieldSpec } from './field'
import type { Filter } from './filters'
import type { Dashboard, Metric, MetricResult } from './metrics'
import type { Resource } from './resource'
import DashboardView from './views/dashboard.vue'
import FormView from './views/form.vue'
import IndexView from './views/index.vue'
import SearchView from './views/search.vue'
import ShowView from './views/show.vue'

const PAGES = { dashboard: DashboardView, form: FormView, index: IndexView, search: SearchView, show: ShowView }
type PageName = keyof typeof PAGES

/** The app's copy of a page (`cslug admin:publish`: resources/views/admin/<name>.vue) when it has one, else the package's. */
async function page(ctx: HttpContext, name: PageName): Promise<Component> {
  const copy = join(ctx.app.rootDir, 'resources/views/admin', `${name}.vue`)
  return existsSync(copy) ? ((await import(copy)).default as Component) : PAGES[name]
}

export type AdminOptions = {
  /** The name in the sidebar (default `Admin`). */
  brand?: string
  // biome-ignore lint/suspicious/noExplicitAny: resources of any row type
  resources: Resource<any>[]
  /** Dashboards of metrics (`dashboard(title, [metric…])`): in the sidebar, the first is the home page. */
  dashboards?: Dashboard[]
  /** Run before every route of the panel: sign-in and a gate are yours to give (`auth()`, `can('admin.access')`). */
  middleware?: Middleware[]
}

/** A policy method the panel asks: the five of a resource, or an action's name. */
export type Ability = 'viewAny' | 'view' | 'create' | 'update' | 'delete' | (string & {})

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
  if (!row) throw new NotFoundError(resource.singular.toLowerCase(), String(ctx.params.id))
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
    if (f.type === 'belongsTo') {
      const related = relatedOf(f)
      s = s.refineAsync(
        async (value) =>
          value === undefined || value === null || value === '' || !!(await repoOf(ctx, related).find(value)),
        { message: `Choose an existing ${related.singular.toLowerCase()}.` },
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

/** The related resource of a `belongsTo` / `hasMany` field. */
const relatedOf = (f: Field): Resource => {
  const r = f.extra.related
  const res = (typeof r === 'function' ? (r as () => Resource)() : r) as Resource | undefined
  if (!res?.slug) throw new Error(`field ${f.name}: its related resource is missing`)
  return res
}

/**
 * The titles (and links) of the records the rows' `belongsTo` fields point to, in one query per field:
 * `row['<field>__label']`, `row['<field>__href']`.
 */
async function withRelations(
  ctx: HttpContext,
  res: Resource,
  rows: Row[],
  place: 'index' | 'detail' | 'update',
): Promise<Row[]> {
  for (const f of res.fields as Field[]) {
    if (f.type !== 'belongsTo' || !(place === 'update' ? f.editable('update') : f.shownOn(place))) continue
    const related = relatedOf(f)
    const ids = [
      ...new Set(
        rows
          .map((r) => r[f.name])
          .filter((v) => v !== null && v !== undefined)
          .map(String),
      ),
    ]
    if (!ids.length) continue
    const repo = repoOf(ctx, related)
    const key = repo.table.primaryKey
    const found = (await repo
      .query()
      .where({ [key]: inList(ids) } as never)
      .all()) as Row[]
    const byId = new Map(found.map((r) => [String(r[key]), r]))
    for (const row of rows) {
      const target = byId.get(String(row[f.name]))
      if (!target) continue
      row[`${f.name}__label`] = titleOf(related, target, key)
      row[`${f.name}__href`] = route(`admin.${related.slug}.show`, { id: target[key] })
    }
  }
  return rows
}

/** What every page of the panel shows around itself. */
type Chrome = { brand: string; nav: { label: string; href: string; icon?: string; group?: string }[] }

async function chrome(ctx: HttpContext, options: AdminOptions): Promise<Chrome> {
  const nav: Chrome['nav'] = (options.dashboards ?? []).map((d) => ({
    label: d.title,
    href: route('admin.dashboard', { dashboard: d.slug }),
    icon: 'layout-dashboard',
  }))
  for (const res of options.resources)
    if (await allowed(ctx, res, 'viewAny'))
      nav.push({ label: res.label, href: route(`admin.${res.slug}.index`), icon: res.icon, group: res.group })
  return { brand: options.brand ?? 'Admin', nav }
}

const specs = (resource: Resource, place: 'index' | 'detail' | 'create' | 'update') =>
  (resource.fields as Field[])
    .filter(
      (f) => f.type !== 'hasMany' && (place === 'create' || place === 'update' ? f.editable(place) : f.shownOn(place)),
    )
    .map((f) => {
      const spec = f.spec()
      if (f.type === 'belongsTo') {
        const related = relatedOf(f)
        spec.related = { slug: related.slug, label: related.singular, options: route(`admin.${related.slug}.options`) }
      }
      return spec
    })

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
    const dashboards = options.dashboards ?? []
    const showDashboard = async (ctx: HttpContext, d: Dashboard) => {
      const results = await Promise.all(d.metrics.map((m) => m.run(ctx)))
      return view(await page(ctx, 'dashboard'), {
        ...(await chrome(ctx, options)),
        title: d.title,
        values: results.filter((r) => r.kind === 'value'),
        panels: results.filter((r) => r.kind !== 'value'),
      })
    }
    r.get('/', async (ctx) => {
      if (dashboards[0]) return showDashboard(ctx, dashboards[0])
      for (const res of resources)
        if (await allowed(ctx, res, 'viewAny')) return redirect().route(`admin.${res.slug}.index`)
      throw new ForbiddenError()
    }).name('home')

    r.get('/dashboards/:dashboard', async (ctx) => {
      const d = dashboards.find((x) => x.slug === ctx.params.dashboard)
      if (!d) throw new NotFoundError('dashboard', String(ctx.params.dashboard))
      return showDashboard(ctx, d)
    }).name('dashboard')

    r.get('/search', async (ctx) => {
      const q = (ctx.request.query('q') ?? '').trim().slice(0, 100)
      const groups: { label: string; href: string; total: number; items: { title: string; href: string }[] }[] = []
      if (q)
        for (const res of resources as Resource[]) {
          const search = searchColumns(res)
          if (!search.length || !(await allowed(ctx, res, 'viewAny'))) continue
          const repo = repoOf(ctx, res)
          const found = await tableQuery(
            repo,
            { query: (k) => (k === 'q' ? q : k === 'perPage' ? '5' : undefined) },
            {
              search,
              perPage: 5,
            },
          )
          if (!found.meta.total) continue
          const key = repo.table.primaryKey
          groups.push({
            label: res.label,
            total: found.meta.total,
            href: `${route(`admin.${res.slug}.index`)}?q=${encodeURIComponent(q)}`,
            items: (found.rows as Row[]).map((row) => ({
              title: titleOf(res, row, key),
              href: route(`admin.${res.slug}.show`, { id: row[key] }),
            })),
          })
        }
      return view(await page(ctx, 'search'), { ...(await chrome(ctx, options)), q, groups })
    }).name('search')

    for (const res of resources as Resource[]) {
      const name = (action: string) => `admin.${res.slug}.${action}`
      // a select filter without options takes them from the field of that name
      for (const f of res.filters ?? [])
        if (f.kind === 'select' && !f.options) {
          const fieldOptions = (res.fields as Field[]).find((x) => x.name === f.key)?.spec().options
          if (!fieldOptions)
            throw new Error(`filter.select('${f.key}') on ${res.slug}: give its options (no field.select('${f.key}'))`)
          f.options = fieldOptions
        }

      r.get(`/${res.slug}`, async (ctx) => {
        await authorize(ctx, res, 'viewAny')
        const repo = repoOf(ctx, res)
        const fields = res.fields as Field[]
        const columns = repo.table.columns as Record<string, unknown>
        const sortable = fields.filter((f) => f.isSortable && f.name in columns).map((f) => f.name)
        const read = (k: string) => ctx.request.query(k) || undefined
        const filters = (res.filters ?? []) as Filter[]
        const table = await tableQuery(repo, ctx.request, {
          search: searchColumns(res),
          sortable,
          defaultSort: res.defaultSort ?? ('createdAt' in columns ? '-createdAt' : undefined),
          perPage: res.perPage ?? 25,
          scope: (q) => filters.reduce((query, f) => f.narrow(query as Query<Table>, read), q as Query<Table>) as never,
        })
        const key = repo.table.primaryKey
        const rows = []
        await withRelations(ctx, res, table.rows as Row[], 'index')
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
        return view(await page(ctx, 'index'), {
          ...(await chrome(ctx, options)),
          resource: { slug: res.slug, label: res.label, singular: res.singular },
          fields: specs(res, 'index'),
          table: { ...table, rows },
          canCreate: await allowed(ctx, res, 'create'),
          filters: filters.map((f) => f.spec(read)),
          views: (res.views ?? []).map((v) => ({
            name: v.name,
            href: `${route(name('index'))}?${new URLSearchParams(v.filters)}`,
            active: Object.entries(v.filters).every(([k, val]) => read(k) === val),
          })),
          actions: ((res.actions ?? []) as Action[]).map((a) => a.spec()),
          metrics: (await Promise.all(
            ((res.metrics ?? []) as Metric[]).map((m) => m.run(ctx, res.repository)),
          )) as MetricResult[],
        })
      }).name(`${res.slug}.index`)

      r.get(`/${res.slug}/create`, async (ctx) => {
        await authorize(ctx, res, 'create')
        const values: Row = {}
        for (const f of res.fields as Field[]) if (f.editable('create')) values[f.name] = formValue(f, f.defaultValue)
        return view(await page(ctx, 'form'), {
          ...(await chrome(ctx, options)),
          resource: { slug: res.slug, label: res.label, singular: res.singular },
          title: `New ${res.singular.toLowerCase()}`,
          fields: specs(res, 'create'),
          values,
          labels: {},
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
        await withRelations(ctx, res, [row], 'detail')
        return view(await page(ctx, 'show'), {
          relations: await hasManyOf(ctx, res, row, key),
          ...(await chrome(ctx, options)),
          resource: { slug: res.slug, label: res.label, singular: res.singular },
          title: titleOf(res, row, key),
          id: String(row[key]),
          fields: specs(res, 'detail'),
          row: displayRow(res, row, 'detail'),
          canUpdate: await allowed(ctx, res, 'update', row),
          canDelete: await allowed(ctx, res, 'delete', row),
          actions: await actionsFor(ctx, res, row),
        })
      }).name(`${res.slug}.show`)

      r.get(`/${res.slug}/:id/edit`, async (ctx) => {
        const row = await find(ctx, res)
        await authorize(ctx, res, 'update', row)
        const key = primaryKey(ctx, res)
        const values: Row = {}
        for (const f of res.fields as Field[]) if (f.editable('update')) values[f.name] = formValue(f, row[f.name])
        await withRelations(ctx, res, [row], 'update')
        const labels: Record<string, string> = {}
        for (const f of res.fields as Field[])
          if (f.type === 'belongsTo' && row[`${f.name}__label`]) labels[f.name] = String(row[`${f.name}__label`])
        return view(await page(ctx, 'form'), {
          labels,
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

      r.post(`/${res.slug}/actions/:action`, (ctx) => runAction(ctx, res)).name(`${res.slug}.action`)

      // what a belongsTo combobox elsewhere offers: [{ value, label }] matching ?q=
      r.get(`/${res.slug}/options`, async (ctx) => {
        await authorize(ctx, res, 'viewAny')
        const repo = repoOf(ctx, res)
        const key = repo.table.primaryKey
        const found = await tableQuery(repo, ctx.request, { search: searchColumns(res), perPage: 20 })
        return (found.rows as Row[]).map((row) => ({ value: String(row[key]), label: titleOf(res, row, key) }))
      }).name(`${res.slug}.options`)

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

/** The columns a resource's search looks in. */
function searchColumns(res: Resource): string[] {
  return (
    (res.search as string[] | undefined) ?? (res.fields as Field[]).filter((f) => f.isSearchable).map((f) => f.name)
  )
}

/** The actions this user may run on this record. */
async function actionsFor(ctx: HttpContext, res: Resource, row: Row) {
  const out = []
  for (const a of (res.actions ?? []) as Action[]) if (await allowed(ctx, res, a.name, row)) out.push(a.spec())
  return out
}

/**
 * `POST /<slug>/actions/<name>` with `ids[]` (and the action's fields): run it on the records the policy allows
 * (its method of the action's name), then go back with a toast. With @cslug/security, each record's run is audited.
 */
async function runAction(ctx: HttpContext, res: Resource): Promise<unknown> {
  const act = ((res.actions ?? []) as Action[]).find((a) => a.name === ctx.params.action)
  if (!act) throw new NotFoundError('action', String(ctx.params.action))
  const body = await ctx.request.body()
  const raw = body.ids ?? body['ids[]']
  const ids = (Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).map(String).filter(Boolean)
  const shape: Record<string, Schema> = {}
  for (const f of act.inputs) shape[f.name] = f.inputSchema()
  const input = act.inputs.length ? ((await ctx.request.validate(v.object(shape))) as Row) : {}
  if (!ids.length) return redirect().back().with('error', 'Select at least one record.')
  const repo = repoOf(ctx, res)
  const key = repo.table.primaryKey
  const found = (await repo
    .query()
    .where({ [key]: inList(ids) } as never)
    .all()) as Row[]
  const rows: Row[] = []
  for (const row of found) if (await allowed(ctx, res, act.name, row)) rows.push(row)
  if (!rows.length) throw new ForbiddenError()
  const user = authOf(ctx)?.userOrNull() as { id?: unknown } | null | undefined
  let message: unknown
  if (act.job) {
    await act.job.dispatch({
      ids: rows.map((r) => String(r[key])),
      fields: input,
      by: user?.id == null ? null : String(user.id),
    })
    message = `${act.label}: queued for ${rows.length}.`
  } else message = await act.run?.(rows, { repo, input, ctx })
  await audit(
    ctx,
    `admin.${res.slug}.${act.name}`,
    res.slug,
    rows.map((r) => String(r[key])),
    input,
  )
  return redirect()
    .back()
    .with('success', typeof message === 'string' ? message : `${act.label}: ${rows.length} done.`)
}

/** @cslug/security, as far as actions use it (optional: loaded at runtime). */
type SecurityModule = { Audit: Class<{ store?: unknown; record(action: string, options: object): Promise<void> }> }
const importOptional = <M>(name: string): Promise<M> => import(name)

async function audit(ctx: HttpContext, actionName: string, type: string, ids: string[], data: Row): Promise<void> {
  const security = await importOptional<SecurityModule>('@cslug/security').catch(() => undefined)
  if (!security || !ctx.app.has(security.Audit)) return
  const log = ctx.app.resolve(security.Audit)
  if (!log.store) return
  for (const id of ids) await log.record(actionName, { subject: { type, id }, data })
}

/** A record's `hasMany` relations: the first related records (linked), the total, and the filtered list when there is one. */
async function hasManyOf(ctx: HttpContext, res: Resource, row: Row, key: string) {
  const out: { label: string; total: number; items: { title: string; href: string }[]; href?: string }[] = []
  for (const f of res.fields as Field[]) {
    if (f.type !== 'hasMany') continue
    const related = relatedOf(f)
    if (!(await allowed(ctx, related, 'viewAny'))) continue
    const fk = f.extra.foreignKey as string
    const repo = repoOf(ctx, related)
    const rkey = repo.table.primaryKey
    const where = { [fk]: row[key] } as never
    const [items, total] = await Promise.all([
      repo.query().where(where).limit(10).all() as Promise<Row[]>,
      repo.count(where),
    ])
    const filtered = (related.filters ?? []).some((x: Filter) => x.key === fk)
    out.push({
      label: f.title,
      total,
      items: items.map((r) => ({
        title: titleOf(related, r, rkey),
        href: route(`admin.${related.slug}.show`, { id: r[rkey] }),
      })),
      href: filtered
        ? `${route(`admin.${related.slug}.index`)}?${fk}=${encodeURIComponent(String(row[key]))}`
        : undefined,
    })
  }
  return out
}
