import type { ValueFormat } from './format'

/** The props of `LineChart`, `AreaChart` and `BarChart`. */
export type CartesianChartProps = {
  /** One object per x value: `[{ day: '2027-01-01', free: 3, paid: 1 }, …]`. */
  data: Record<string, unknown>[]
  /** The key of the x value. */
  x: string
  /** The key (or keys: one series each) of the y values. */
  y: string | string[]
  /** Series names, by key. */
  labels?: Record<string, string>
  /** Height in the chart's own units (the width is 600; the chart scales to its container). Default 240. */
  height?: number
  /** One colour per series (default `--cs-chart-1…8`). */
  colors?: string[]
  format?: ValueFormat
  xFormat?: 'date' | ((v: unknown) => string)
  /** For `format: 'money'`: values in minor units of this currency. */
  currency?: string
  stacked?: boolean
  title?: string
  /** Show the legend (default: with several series). */
  legend?: boolean
}
