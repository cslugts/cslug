/** How the panel writes a value on the list and the detail page. */
import { formatDate, formatMoney } from '@cslug/vue'
import type { FieldSpec } from './field'

export function displayValue(f: FieldSpec, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  switch (f.type) {
    case 'money':
      return typeof value === 'object' && value !== null && 'amount' in value
        ? formatMoney(
            (value as unknown as { amount: bigint }).amount,
            (value as unknown as { currency: string }).currency,
          )
        : formatMoney(value as never, f.currency)
    case 'date':
      return formatDate(value as Date | string)
    case 'datetime':
      return formatDate(value as Date | string, { dateStyle: 'medium', timeStyle: 'short' } as never)
    case 'boolean':
      return value ? 'Yes' : 'No'
    case 'select':
      return f.options?.find((o) => o.value === String(value))?.label ?? String(value)
    case 'json':
      return JSON.stringify(value)
    case 'number':
      return typeof value === 'number' || typeof value === 'bigint'
        ? new Intl.NumberFormat().format(value)
        : String(value)
    default:
      return String(value)
  }
}
