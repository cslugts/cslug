import { formatDate, formatMoney } from '@cslug/vue'

/** How chart values are written: `number`, `compact` (1.2K), `money` (minor units, with `currency`), `percent` (0.12 → 12%), or a function. */
export type ValueFormat = 'number' | 'compact' | 'money' | 'percent' | ((value: number) => string)

export function formatValue(value: number, format: ValueFormat | undefined, locale: string, currency?: string): string {
  if (typeof format === 'function') return format(value)
  switch (format) {
    case 'money':
      return formatMoney(Math.round(value), currency)
    case 'percent':
      return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(value)
    case 'compact':
      return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
    default:
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)
  }
}

/** An axis label: compact numbers (money in major units, compact) so ticks stay short. */
export function formatTick(value: number, format: ValueFormat | undefined, locale: string, currency?: string): string {
  if (format === 'money' && currency) {
    const digits =
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value / 10 ** digits)
  }
  if (format === 'percent' || typeof format === 'function') return formatValue(value, format, locale, currency)
  return formatValue(value, 'compact', locale)
}

/** The x value as a label: dates (`YYYY-MM-DD` or a Date) in the locale's short style, the rest as text. */
export function formatX(value: unknown, format: 'date' | ((v: unknown) => string) | undefined): string {
  if (typeof format === 'function') return format(value)
  if (format === 'date' || value instanceof Date || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)))
    return formatDate(value as Date | string, { month: 'short', day: 'numeric' } as never)
  return String(value ?? '')
}
