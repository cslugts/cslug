/**
 * Metrics: numbers and charts from a repository's table, computed on the server and drawn by
 * `@cslug/vue-components` (stat cards, SVG charts). On a dashboard (`dashboard(title, [...])`) or above a resource's
 * list (its `metrics`).
 */
import type { Class } from '@cslug/core'
import { Database, type RepositoryApi, type SqlFragment, sql, type Table } from '@cslug/database'
import type { HttpContext } from '@cslug/http'

// biome-ignore lint/suspicious/noExplicitAny: any repository class
type RepositoryClass = abstract new (...args: any[]) => RepositoryApi<Table>
export type Aggregate = { count?: true; sum?: string; avg?: string }
export type MetricFormat = 'number' | 'money' | 'percent' | 'compact'

/** What a dashboard draws (plain data: it reaches the views). */
export type MetricResult =
  | {
      kind: 'value'
      label: string
      value: number
      trend: number | null
      format?: MetricFormat
      currency?: string
      hint?: string
    }
  | {
      kind: 'trend'
      label: string
      data: { x: string; y: number }[]
      chart: 'line' | 'bar'
      format?: MetricFormat
      currency?: string
    }
  | {
      kind: 'partition'
      label: string
      data: { label: string; value: number }[]
      format?: MetricFormat
      currency?: string
    }
  | { kind: 'table'; label: string; columns: string[]; rows: Record<string, string>[] }

type Common = { format?: MetricFormat; currency?: string; where?: (t: Table) => SqlFragment<unknown> }

const DAY = 86_400_000
/** `'30d'`, `'12w'`, `'6m'` → milliseconds (a month: 30 days). */
const span = (range: string) => {
  const m = /^(\d+)([dwm])$/.exec(range)
  if (!m) throw new Error(`metric range "${range}": use 7d, 12w or 6m`)
  return Number(m[1]) * { d: 1, w: 7, m: 30 }[m[2] as 'd' | 'w' | 'm'] * DAY
}

const col = (table: Table, key: string) => {
  const c = (table.c as Record<string, unknown>)[key]
  if (!c) throw new Error(`metric: ${table.name} has no column "${key}"`)
  return c
}

/** `count(*)`, `sum(col)` or `avg(col)`. */
const aggregate = (table: Table, a: Aggregate) =>
  a.sum
    ? sql`coalesce(sum(${col(table, a.sum)}), 0)`
    : a.avg
      ? sql`coalesce(avg(${col(table, a.avg)}), 0)`
      : sql`count(*)`

const whereOf = (parts: (SqlFragment<unknown> | undefined)[]) => {
  const list = parts.filter((p): p is SqlFragment<unknown> => !!p)
  return list.length ? sql`where ${sql.join(list, sql` and `)}` : sql``
}

export class Metric {
  repository?: RepositoryClass
  constructor(
    readonly label: string,
    readonly compute: (ctx: HttpContext, repo: RepositoryApi<Table>, db: Database) => Promise<MetricResult>,
  ) {}

  /** Run it with the repository's table (the resource's, when the metric names none). */
  async run(ctx: HttpContext, fallback?: RepositoryClass): Promise<MetricResult> {
    const Repo = this.repository ?? fallback
    if (!Repo) throw new Error(`metric "${this.label}": give it a repository`)
    return this.compute(ctx, ctx.resolve(Repo as Class<RepositoryApi<Table>>), ctx.resolve(Database))
  }
}

const withRepo = (m: Metric, repo?: RepositoryClass) => {
  m.repository = repo
  return m
}
/** `metric.x(label, Repo, options)` or, on a resource, `metric.x(label, options)`. */
const args = <O>(a: RepositoryClass | O, b?: O): [RepositoryClass | undefined, O] =>
  typeof a === 'function' ? [a as RepositoryClass, b as O] : [undefined, a as O]

export const metric = {
  /**
   * One number: `count`, `sum` or `avg` of a column; with `range` (`'30d'`) only the rows of that period (by `column`,
   * default `createdAt`), and with `compare` the change from the period before, in percent.
   */
  value(
    label: string,
    a: RepositoryClass | (Aggregate & Common & { range?: string; column?: string; compare?: boolean }),
    b?: Aggregate & Common & { range?: string; column?: string; compare?: boolean },
  ) {
    const [repo, o] = args(a, b)
    return withRepo(
      new Metric(label, async (_ctx, repo, db) => {
        const table = repo.table
        const now = Date.now()
        const at = o.range ? col(table, o.column ?? 'createdAt') : undefined
        const period = async (from?: Date, to?: Date) => {
          const row = await db.maybeOne<{ total: string | number }>(
            sql`select ${aggregate(table, o)} as total from ${table} ${whereOf([
              o.where?.(table),
              at && from ? sql`${at} >= ${from}` : undefined,
              at && to ? sql`${at} < ${to}` : undefined,
            ])}`,
          )
          return Number(row?.total ?? 0)
        }
        const length = o.range ? span(o.range) : 0
        const value = o.range ? await period(new Date(now - length), new Date(now)) : await period()
        let trend: number | null = null
        if (o.range && o.compare) {
          const before = await period(new Date(now - 2 * length), new Date(now - length))
          trend = before ? Math.round(((value - before) / before) * 1000) / 10 : null
        }
        return {
          kind: 'value',
          label,
          value,
          trend,
          format: o.format,
          currency: o.currency,
          hint: o.range ? `last ${o.range}` : undefined,
        }
      }),
      repo,
    )
  },

  /** A series per day, week or month over the last `days` (by `column`, default `createdAt`): a line or bar chart. */
  trend(
    label: string,
    a:
      | RepositoryClass
      | (Aggregate &
          Common & { column?: string; by?: 'day' | 'week' | 'month'; days?: number; chart?: 'line' | 'bar' }),
    b?: Aggregate & Common & { column?: string; by?: 'day' | 'week' | 'month'; days?: number; chart?: 'line' | 'bar' },
  ) {
    const [repo, o] = args(a, b)
    return withRepo(
      new Metric(label, async (_ctx, repo, db) => {
        const table = repo.table
        const by = o.by ?? 'day'
        const at = col(table, o.column ?? 'createdAt')
        const since = new Date(Date.now() - (o.days ?? 30) * DAY)
        const rows = await db.many<{ bucket: Date; total: string | number }>(
          sql`select date_trunc(${by}, ${at}) as bucket, ${aggregate(table, o)} as total from ${table}
            ${whereOf([o.where?.(table), sql`${at} >= ${since}`])} group by 1 order by 1`,
        )
        const totals = new Map(rows.map((r) => [new Date(r.bucket).toISOString().slice(0, 10), Number(r.total)]))
        // every bucket of the period, empty ones as 0
        const data: { x: string; y: number }[] = []
        const cursor = new Date(
          Date.UTC(since.getUTCFullYear(), since.getUTCMonth(), by === 'month' ? 1 : since.getUTCDate()),
        )
        if (by === 'week') cursor.setUTCDate(cursor.getUTCDate() - ((cursor.getUTCDay() + 6) % 7))
        while (cursor.getTime() <= Date.now()) {
          const x = cursor.toISOString().slice(0, 10)
          data.push({ x, y: totals.get(x) ?? 0 })
          if (by === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1)
          else cursor.setUTCDate(cursor.getUTCDate() + (by === 'week' ? 7 : 1))
        }
        return { kind: 'trend', label, data, chart: o.chart ?? 'line', format: o.format, currency: o.currency }
      }),
      repo,
    )
  },

  /** How the rows split by a column's values (the `limit` largest, the rest as "Other"): a donut. */
  partition(
    label: string,
    a: RepositoryClass | (Aggregate & Common & { column: string; limit?: number; labels?: Record<string, string> }),
    b?: Aggregate & Common & { column: string; limit?: number; labels?: Record<string, string> },
  ) {
    const [repo, o] = args(a, b)
    return withRepo(
      new Metric(label, async (_ctx, repo, db) => {
        const table = repo.table
        const rows = await db.many<{ label: unknown; total: string | number }>(
          sql`select ${col(table, o.column)} as label, ${aggregate(table, o)} as total from ${table}
            ${whereOf([o.where?.(table)])} group by 1 order by 2 desc`,
        )
        const limit = o.limit ?? 6
        const top = rows.slice(0, limit).map((r) => ({
          label: o.labels?.[String(r.label)] ?? (r.label === null ? '—' : String(r.label)),
          value: Number(r.total),
        }))
        const other = rows.slice(limit).reduce((sum, r) => sum + Number(r.total), 0)
        if (other) top.push({ label: 'Other', value: other })
        return { kind: 'partition', label, data: top, format: o.format, currency: o.currency }
      }),
      repo,
    )
  },

  /** A few rows (`columns`), newest first by default: the latest orders. */
  table(
    label: string,
    a: RepositoryClass | (Common & { columns: string[]; limit?: number; orderBy?: string }),
    b?: Common & { columns: string[]; limit?: number; orderBy?: string },
  ) {
    const [repo, o] = args(a, b)
    return withRepo(
      new Metric(label, async (_ctx, r) => {
        const table = r.table
        const order = o.orderBy ?? ('createdAt' in table.columns ? '-createdAt' : undefined)
        let q = r.query()
        if (order) q = q.orderBy(order.replace(/^-/, '') as never, order.startsWith('-') ? 'desc' : 'asc')
        const rows = (await q.limit(o.limit ?? 5).all()) as Record<string, unknown>[]
        const show = (v: unknown) =>
          v instanceof Date
            ? v.toISOString().slice(0, 16).replace('T', ' ')
            : v === null || v === undefined
              ? '—'
              : String(v)
        return {
          kind: 'table',
          label,
          columns: o.columns,
          rows: rows.map((row) => Object.fromEntries(o.columns.map((c) => [c, show(row[c])]))),
        }
      }),
      repo,
    )
  },

  /** Your own: compute a value, a trend or a partition yourself. */
  custom(label: string, compute: (ctx: HttpContext) => Promise<Omit<MetricResult, 'label'>>) {
    const m = new Metric(label, async (ctx) => ({ ...(await compute(ctx)), label }) as MetricResult)
    m.run = (ctx) => m.compute(ctx, undefined as never, undefined as never)
    return m
  },
}

/** A dashboard of the panel: metrics in a grid. The first one is the panel's home page. */
export type Dashboard = { title: string; slug: string; metrics: Metric[] }

export const dashboard = (title: string, metrics: Metric[], options: { slug?: string } = {}): Dashboard => ({
  title,
  slug:
    options.slug ??
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, ''),
  metrics,
})
