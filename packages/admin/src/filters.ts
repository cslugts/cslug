/**
 * Filters of a resource's list: a GET form beside the table, so a filtered list is a URL (bookmark it, share it).
 * `filter.select('role')`, `filter.boolean('verified')`, `filter.dateRange('createdAt')`, `filter.custom(…)`.
 */
import { gte, lt, type Query, type Table } from '@cslug/database'
import { humanize } from './field'

type Q = Query<Table>
export type FilterKind = 'select' | 'boolean' | 'dateRange' | 'custom' | 'belongsTo'

/** What the list's view needs to draw a filter (plain data). */
export type FilterSpec = {
  key: string
  kind: FilterKind
  label: string
  options?: { value: string; label: string }[]
  /** The current values: `value`, or `from` / `to` for a date range. */
  value?: string
  from?: string
  to?: string
}

export class Filter {
  title: string

  constructor(
    readonly key: string,
    readonly kind: FilterKind,
    public options?: { value: string; label: string }[],
    readonly apply?: (query: Q, value: string) => Q,
  ) {
    this.title = humanize(key)
  }

  label(text: string): this {
    this.title = text
    return this
  }

  /** The query keys this filter reads. */
  get keys(): string[] {
    return this.kind === 'dateRange' ? [`${this.key}_from`, `${this.key}_to`] : [this.key]
  }

  /** Narrow `query` by what the request asks (values outside the options are ignored). */
  narrow(query: Q, read: (key: string) => string | undefined): Q {
    if (this.kind === 'dateRange') {
      const from = valid(read(`${this.key}_from`))
      const to = valid(read(`${this.key}_to`))
      if (from) query = query.where({ [this.key]: gte(new Date(`${from}T00:00:00Z`)) } as never)
      // `to` is inclusive: before the next day
      if (to)
        query = query.where({ [this.key]: lt(new Date(new Date(`${to}T00:00:00Z`).getTime() + 86_400_000)) } as never)
      return query
    }
    const value = read(this.key)
    if (!value || (this.options && !this.options.some((o) => o.value === value))) return query
    if (this.kind === 'custom') return this.apply ? this.apply(query, value) : query
    if (this.kind === 'belongsTo') return query.where({ [this.key]: value } as never)
    if (this.kind === 'boolean') return query.where({ [this.key]: value === 'true' } as never)
    return query.where({ [this.key]: value } as never)
  }

  spec(read: (key: string) => string | undefined): FilterSpec {
    return {
      key: this.key,
      kind: this.kind,
      label: this.title,
      options: this.options,
      value: this.kind === 'dateRange' ? undefined : read(this.key),
      from: this.kind === 'dateRange' ? valid(read(`${this.key}_from`)) : undefined,
      to: this.kind === 'dateRange' ? valid(read(`${this.key}_to`)) : undefined,
    }
  }
}

const valid = (date: string | undefined) => (date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined)
const listOf = (options: Record<string, string> | readonly string[]) =>
  Array.isArray(options)
    ? options.map((o) => ({ value: o, label: humanize(o) }))
    : Object.entries(options as Record<string, string>).map(([value, label]) => ({ value, label }))

export const filter = {
  /** One of the choices (default: the options of the resource's `field.select` of that name). */
  select: (column: string, options?: Record<string, string> | readonly string[]) =>
    new Filter(column, 'select', options ? listOf(options) : undefined),
  boolean: (column: string) =>
    new Filter(column, 'boolean', [
      { value: 'true', label: 'Yes' },
      { value: 'false', label: 'No' },
    ]),
  /** From and to dates (inclusive) on a date or timestamp column: `?createdAt_from=…&createdAt_to=…`. */
  dateRange: (column: string) => new Filter(column, 'dateRange'),
  /**
   * The records pointing to one record (`?teamId=…`): what a `hasMany` field's "View all" link opens. Shown in the
   * toolbar only while it is set.
   */
  belongsTo: (column: string) => new Filter(column, 'belongsTo'),
  /** Your own condition: `filter.custom('big', { label: 'Big spenders', options: ['yes'] }, (q) => q.where(…))`. */
  custom: (
    key: string,
    options: { label?: string; options?: Record<string, string> | readonly string[] },
    apply: (query: Q, value: string) => Q,
  ) => {
    const f = new Filter(
      key,
      'custom',
      options.options ? listOf(options.options) : [{ value: '1', label: 'Yes' }],
      apply,
    )
    if (options.label) f.title = options.label
    return f
  },
}
