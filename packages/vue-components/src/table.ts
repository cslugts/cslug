/** Helpers of `DataTable`, shared by its server render and the browser. */
import { formatDate, formatMoney, useRequest } from '@cslug/vue'

export type ColumnFormat = 'date' | 'datetime' | 'money' | 'number' | 'boolean'

export type TableColumn<R = Record<string, unknown>> = {
  key: string
  /** The header (default: the key, in words). */
  label?: string
  sortable?: boolean
  format?: ColumnFormat | ((value: unknown, row: R) => string)
  align?: 'start' | 'center' | 'end'
  /** A currency for `money` values in minor units (a `Money` carries its own). */
  currency?: string
}

/** `createdAt` → `Created at`. */
export const humanize = (key: string) => {
  const words = key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** `a.b` in a row. */
export const valueAt = (row: unknown, key: string): unknown =>
  key.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown> | null | undefined)?.[k], row)

/** A cell's text. */
export function formatCell<R>(column: TableColumn<R>, row: R): string {
  const value = valueAt(row, column.key)
  if (typeof column.format === 'function') return column.format(value, row)
  if (value === null || value === undefined || value === '') return '—'
  switch (column.format) {
    case 'date':
      return formatDate(value as Date | string)
    case 'datetime':
      return formatDate(value as Date | string, { dateStyle: 'medium', timeStyle: 'short' } as never)
    case 'money':
      // a Money (or { amount, currency }), or minor units with the column's currency
      return typeof value === 'object'
        ? formatMoney((value as { amount: bigint }).amount, (value as { currency: string }).currency)
        : formatMoney(value as never, column.currency)
    case 'number':
      return typeof value === 'number' || typeof value === 'bigint'
        ? new Intl.NumberFormat().format(value)
        : String(value)
    case 'boolean':
      return value ? '✓' : '—'
    default:
      return String(value)
  }
}

/** The URL of the current list with some query values changed (`null` removes one); page 1 unless given. */
export function listUrl(changes: Record<string, string | number | null>, base?: string): string {
  let href = base
  if (!href) {
    try {
      href = typeof location !== 'undefined' ? location.href : useRequest().url
    } catch {
      href = '/'
    }
  }
  const url = new URL(href, 'http://localhost')
  if (!('page' in changes)) url.searchParams.delete('page')
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === '') url.searchParams.delete(k)
    else url.searchParams.set(k, String(v))
  }
  return `${url.pathname}${url.search}`
}
