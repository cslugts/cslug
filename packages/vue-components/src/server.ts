/**
 * Server side of `DataTable`: `tableQuery()` reads the list's query string (search, filters, sort, page) and runs
 * it against a repository (`@cslug/database`, an optional peer of this package). Import it from
 * `@cslug/vue-components/server`.
 */
import { type Query, type RepositoryApi, type Row, sql, type Table } from '@cslug/database'

/** What `DataTable` needs to render a list: the rows of the page and the state of its controls. */
export type TableResult<R = Record<string, unknown>> = {
  rows: R[]
  meta: { page: number; perPage: number; total: number; lastPage: number }
  /** The current sort, or null. */
  sort: { key: string; dir: 'asc' | 'desc' } | null
  /** The search text (`?q=`). */
  search: string
  /** The filters applied, by key (`?plan=pro`). */
  filters: Record<string, string>
  /** What the table offers: sortable columns, filters with their choices (`null`: any value), whether it searches. */
  options: { sortable: string[]; filters: Record<string, string[] | null>; searchable: boolean }
}

export type TableOptions<K extends string> = {
  /** Columns the search box looks in (case-insensitive, anywhere in the text). */
  search?: K[]
  /** Columns the list can be sorted by (`?sort=name`, `?sort=-createdAt`). */
  sortable?: K[]
  /** Without `?sort=`: `'name'`, or `'-createdAt'` for descending. */
  defaultSort?: K | `-${K}`
  /** Equality filters: the allowed values, or `true` for any value. */
  filters?: Partial<Record<K, readonly string[] | true>>
  /** Rows per page (default 25); `?perPage=` may ask for up to `maxPerPage` (default 100). */
  perPage?: number
  maxPerPage?: number
  /** Narrow the query first (the owner's rows only…). */
  scope?: (query: Query<Table>) => Query<Table>
}

/** The request's query string (an `HttpContext`'s `request`, or anything with `query(key)`). */
export type QuerySource = { query(key: string): string | undefined }

const int = (v: string | undefined, fallback: number) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

/** `%` and `_` match literally in the search text. */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

/**
 * One page of a repository's rows, as the query string asks: `?q=` (search), filters (`?plan=pro`), `?sort=`
 * (`-` for descending), `?page=`, `?perPage=`. Only what `options` allows is used; anything else is ignored.
 */
export async function tableQuery<T extends Table>(
  repository: RepositoryApi<T>,
  request: QuerySource,
  options: TableOptions<keyof Row<T> & string> = {},
): Promise<TableResult<Awaited<ReturnType<Query<T>['all']>>[number]>> {
  const columns = repository.table.c as Record<string, unknown>
  for (const key of [...(options.search ?? []), ...(options.sortable ?? []), ...Object.keys(options.filters ?? {})])
    if (!(key in columns)) throw new Error(`tableQuery(): ${repository.table.name} has no column "${key}"`)

  let query = (options.scope ? options.scope(repository.query() as never) : repository.query()) as Query<T>

  const search = (request.query('q') ?? '').trim().slice(0, 200)
  if (search && options.search?.length) {
    const pattern = likePattern(search)
    const terms = options.search.map((k) => sql`${columns[k]}::text ilike ${pattern}`)
    query = query.whereSql(sql`(${sql.join(terms, sql` or `)})`)
  }

  const filters: Record<string, string> = {}
  for (const [key, allowed] of Object.entries(options.filters ?? {}) as [string, readonly string[] | true][]) {
    const value = request.query(key)
    if (!value || (allowed !== true && !allowed.includes(value))) continue
    filters[key] = value
    query = query.where({ [key]: value } as never)
  }

  const sortable = (options.sortable ?? []) as string[]
  const parse = (value: string | undefined) => {
    const key = (value ?? '').replace(/^-/, '')
    return key ? { key, dir: value?.startsWith('-') ? ('desc' as const) : ('asc' as const) } : null
  }
  // `?sort=` when it names a sortable column, else the default
  const asked = parse(request.query('sort'))
  const sort = asked && sortable.includes(asked.key) ? asked : parse(options.defaultSort)
  if (sort) query = query.orderBy(sort.key as never, sort.dir)

  const perPage = Math.min(int(request.query('perPage'), options.perPage ?? 25), options.maxPerPage ?? 100)
  const page = await query.paginate(int(request.query('page'), 1), perPage)
  return {
    rows: page.data as never,
    meta: page.meta,
    sort,
    search,
    filters,
    options: {
      sortable,
      filters: Object.fromEntries(
        Object.entries(options.filters ?? {}).map(([k, v]) => [k, v === true ? null : [...(v as string[])]]),
      ),
      searchable: !!options.search?.length,
    },
  }
}
