import type { Class } from '@cslug/core'
import type { RepositoryApi, Row, Table } from '@cslug/database'
import type { Action } from './actions'
import type { Field } from './field'
import type { Filter } from './filters'
import type { Metric } from './metrics'

// biome-ignore lint/suspicious/noExplicitAny: any repository class (its constructor takes injected dependencies)
type RepositoryClass = abstract new (...args: any[]) => RepositoryApi<Table>
/** The row type of a repository class. */
export type RowOf<C extends RepositoryClass> = InstanceType<C> extends RepositoryApi<infer T> ? Row<T> : never

export type ResourceOptions<R> = {
  /** In URLs and route names (default: from the repository's name: `UserRepository` → `users`). */
  slug?: string
  /** The sidebar entry and the list's title (default: the slug in words). */
  label?: string
  /** One record (default: the label without its final s). */
  singular?: string
  icon?: string
  /** A heading in the sidebar that groups resources. */
  group?: string
  /** How a record is named in titles and breadcrumbs (default: its id). */
  title?: (row: R) => string
  /** Columns the list's search box looks in (default: the fields marked `searchable()`). */
  search?: (keyof R & string)[]
  /** Who may do what (guide 15): `viewAny`, `view`, `create`, `update`, `delete`. Without one, every user who passes the panel's middleware may do everything. */
  policy?: Class<object>
  /** The fields, in order (`field.*`); a field's `format()` and `computed()` receive the row. */
  // biome-ignore lint/suspicious/noExplicitAny: the builders are not tied to a row type
  fields: Field<any>[]
  /** Filters beside the list (`filter.*`): a GET form, so a filtered list is a URL. */
  filters?: Filter[]
  /** Filtered lists by name, as tabs above the table: `{ name: 'Unverified', filters: { verified: 'false' } }`. */
  views?: { name: string; filters: Record<string, string> }[]
  /** Actions on selected records and on one record (`action(…)`). */
  // biome-ignore lint/suspicious/noExplicitAny: actions are not tied to a row type either
  actions?: Action<any>[]
  /** Metrics above the list (`metric.*`, without a repository: the resource's). */
  metrics?: Metric[]
  /** List rows per page (default 25). */
  perPage?: number
  /** `'name'` or `'-createdAt'` (default: `-createdAt` when there is such a field). */
  defaultSort?: string
}

export type Resource<R = Record<string, unknown>> = Omit<ResourceOptions<R>, 'slug' | 'label' | 'singular'> & {
  repository: RepositoryClass
  slug: string
  label: string
  singular: string
}

const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ')
const plural = (word: string) =>
  /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : /(s|x|ch|sh)$/.test(word) ? `${word}es` : `${word}s`

/** A resource of the admin panel: a repository and how to show, edit and protect its rows (guide 33). */
export function defineResource<C extends RepositoryClass>(
  repository: C,
  options: ResourceOptions<RowOf<C>>,
): Resource<RowOf<C>> {
  const base = repository.name.replace(/Repository$/, '') || 'record'
  const kebab = words(base).toLowerCase().replace(/\s+/g, '-')
  const slug = options.slug ?? plural(kebab)
  const label = options.label ?? words(slug).replace(/^\w/, (c) => c.toUpperCase())
  const singular =
    options.singular ?? (options.label ? label.replace(/s$/, '') : words(kebab).replace(/^\w/, (c) => c.toUpperCase()))
  return { ...options, repository, slug, label, singular }
}
