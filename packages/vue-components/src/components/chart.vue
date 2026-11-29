<script setup lang="ts">
import { useT } from '@cslug/vue'
import { computed, ref, useId } from 'vue'
import {
  areaPath,
  band,
  labelStep,
  linear,
  linePath,
  monotonePath,
  niceTicks,
  type Point,
  stack,
  toNumber,
} from '../charts/engine'
import { formatTick, formatValue, formatX, type ValueFormat } from '../charts/format'

/**
 * The frame of the cartesian charts (`LineChart`, `AreaChart`, `BarChart`): axes, grid, series, legend, the data
 * as a table for screen readers, and a tooltip when the chart is hydrated (each point and bar also has an SVG
 * `<title>`, which browsers show on hover without any script).
 */
const props = withDefaults(
  defineProps<{
    kind: 'line' | 'area' | 'bar'
    data: Record<string, unknown>[]
    x: string
    y: string | string[]
    /** Series names, by key (default: the key). */
    labels?: Record<string, string>
    height?: number
    colors?: string[]
    format?: ValueFormat
    xFormat?: 'date' | ((v: unknown) => string)
    currency?: string
    stacked?: boolean
    horizontal?: boolean
    curve?: 'linear' | 'smooth'
    title?: string
    legend?: boolean
  }>(),
  { height: 240, curve: 'smooth', legend: undefined },
)
const { locale } = useT()
const id = `cs-chart-${useId()}`
const W = 600
const keys = computed(() => (Array.isArray(props.y) ? props.y : [props.y]))
const colorOf = (i: number) => props.colors?.[i] ?? `var(--cs-chart-${(i % 8) + 1})`
const nameOf = (k: string) => props.labels?.[k] ?? k
const values = computed(() => keys.value.map((k) => props.data.map((row) => toNumber(row[k]))))
const stacked = computed(() => props.stacked && keys.value.length > 1)
const layers = computed(() =>
  stacked.value ? stack(values.value) : values.value.map((s) => s.map((v) => [0, v] as [number, number])),
)
const extent = computed(() => {
  const all = layers.value.flat().flat()
  return niceTicks(Math.min(0, ...all), Math.max(0, ...all), Math.max(2, Math.round(props.height / 60)))
})
const horizontal = computed(() => props.kind === 'bar' && props.horizontal)
const m = computed(() => ({ top: 12, right: 12, bottom: horizontal.value ? 24 : 28, left: horizontal.value ? 96 : 48 }))
const plot = computed(() => ({
  x0: m.value.left,
  x1: W - m.value.right,
  y0: m.value.top,
  y1: props.height - m.value.bottom,
}))
// the value axis, and the category axis (band for bars, points for lines)
const value = computed(() =>
  horizontal.value
    ? linear([extent.value.min, extent.value.max], [plot.value.x0, plot.value.x1])
    : linear([extent.value.min, extent.value.max], [plot.value.y1, plot.value.y0]),
)
const n = computed(() => props.data.length)
const cats = computed(() =>
  horizontal.value
    ? band(n.value, [plot.value.y0, plot.value.y1])
    : band(n.value, [plot.value.x0, plot.value.x1], props.kind === 'bar' ? 0.25 : 0),
)
const xLabels = computed(() => props.data.map((row) => formatX(row[props.x], props.xFormat)))
const shownLabel = computed(() => {
  const room = horizontal.value
    ? Math.floor((plot.value.y1 - plot.value.y0) / 18)
    : Math.floor((plot.value.x1 - plot.value.x0) / 64)
  const step = labelStep(n.value, room)
  return (i: number) => i % step === 0
})
const fmt = (v: number) => formatValue(v, props.format, locale, props.currency)
const tick = (v: number) => formatTick(v, props.format, locale, props.currency)

const lines = computed(() =>
  layers.value.map((layer, s) => {
    const pts: Point[] = layer.map(([, top], i) => [cats.value.center(i), value.value(top)])
    const smooth = props.curve === 'smooth'
    const base = stacked.value
      ? layer.map(([bottom]) => value.value(bottom))
      : value.value(Math.max(0, extent.value.min))
    return {
      points: pts,
      line: smooth ? monotonePath(pts) : linePath(pts),
      area: props.kind === 'area' ? areaPath(pts, base, smooth) : '',
      color: colorOf(s),
    }
  }),
)
const bars = computed(() => {
  const series = keys.value.length
  const grouped = !stacked.value && series > 1
  return layers.value.flatMap((layer, s) =>
    layer.map(([bottom, top], i) => {
      const width = grouped ? cats.value.width / series : cats.value.width
      const offset = cats.value.start(i) + (grouped ? s * width : 0)
      const a = value.value(bottom)
      const b = value.value(top)
      return horizontal.value
        ? { x: Math.min(a, b), y: offset, w: Math.abs(b - a), h: width, color: colorOf(s), s, i }
        : { x: offset, y: Math.min(a, b), w: width, h: Math.abs(b - a), color: colorOf(s), s, i }
    }),
  )
})
const showLegend = computed(() => props.legend ?? keys.value.length > 1)
// hydrated: the category under the pointer
const active = ref<number | null>(null)
const tooltipLeft = computed(() => (active.value === null ? 0 : (cats.value.center(active.value) / W) * 100))
const r = (v: number) => Number(v.toFixed(2))
</script>

<template>
  <figure class="cs-chart" :aria-labelledby="title ? `${id}-title` : undefined">
    <figcaption v-if="title" :id="`${id}-title`" class="cs-chart__title">{{ title }}</figcaption>
    <div class="cs-chart__plot" @mouseleave="active = null">
      <svg class="cs-chart__svg" :viewBox="`0 0 ${W} ${height}`" role="img" :aria-label="title ?? keys.map(nameOf).join(', ')">
        <!-- grid and value axis -->
        <g class="cs-chart__grid">
          <template v-for="t in extent.ticks" :key="t">
            <line v-if="!horizontal" :x1="plot.x0" :x2="plot.x1" :y1="r(value(t))" :y2="r(value(t))" />
            <line v-else :y1="plot.y0" :y2="plot.y1" :x1="r(value(t))" :x2="r(value(t))" />
            <text v-if="!horizontal" :x="plot.x0 - 6" :y="r(value(t))" text-anchor="end" dominant-baseline="middle">{{ tick(t) }}</text>
            <text v-else :x="r(value(t))" :y="plot.y1 + 16" text-anchor="middle">{{ tick(t) }}</text>
          </template>
        </g>
        <!-- category axis -->
        <g class="cs-chart__axis">
          <template v-for="(label, i) in xLabels" :key="i">
            <text v-if="shownLabel(i) && !horizontal" :x="r(cats.center(i))" :y="plot.y1 + 18" text-anchor="middle">{{ label }}</text>
            <text v-else-if="shownLabel(i)" :x="plot.x0 - 6" :y="r(cats.center(i))" text-anchor="end" dominant-baseline="middle">{{ label }}</text>
          </template>
        </g>
        <!-- series -->
        <template v-if="kind === 'bar'">
          <rect v-for="b in bars" :key="`${b.s}-${b.i}`" class="cs-chart__bar" :x="r(b.x)" :y="r(b.y)" :width="r(b.w)"
            :height="r(b.h)" :fill="b.color" :data-active="active === b.i ? '' : undefined" rx="2">
            <title>{{ xLabels[b.i] }} · {{ nameOf(keys[b.s] as string) }}: {{ fmt(values[b.s]?.[b.i] ?? 0) }}</title>
          </rect>
        </template>
        <template v-else>
          <g v-for="(l, s) in lines" :key="s">
            <path v-if="l.area" class="cs-chart__area" :d="l.area" :fill="l.color" />
            <path class="cs-chart__line" :d="l.line" :stroke="l.color" />
            <circle v-for="(p, i) in l.points" :key="i" class="cs-chart__dot" :cx="r(p[0])" :cy="r(p[1])"
              :r="active === i ? 4.5 : 3" :fill="l.color">
              <title>{{ xLabels[i] }} · {{ nameOf(keys[s] as string) }}: {{ fmt(values[s]?.[i] ?? 0) }}</title>
            </circle>
          </g>
          <line v-if="active !== null" class="cs-chart__crosshair" :x1="r(cats.center(active))" :x2="r(cats.center(active))"
            :y1="plot.y0" :y2="plot.y1" />
        </template>
        <!-- hover areas (used once hydrated) -->
        <rect v-for="(_, i) in data" :key="`hit-${i}`" class="cs-chart__hit"
          :x="horizontal ? plot.x0 : r(cats.center(i) - Math.max(cats.step, 1) / 2)"
          :y="horizontal ? r(cats.center(i) - cats.step / 2) : plot.y0"
          :width="horizontal ? plot.x1 - plot.x0 : r(Math.max(cats.step, 1))"
          :height="horizontal ? r(cats.step) : plot.y1 - plot.y0" @mouseenter="active = i" />
      </svg>
      <div v-if="active !== null" class="cs-chart__tooltip" :style="{ left: `${tooltipLeft}%` }" role="status">
        <p class="cs-chart__tooltip-title">{{ xLabels[active] }}</p>
        <p v-for="(k, s) in keys" :key="k"><span class="cs-chart__swatch" :style="{ background: colorOf(s) }" />{{ nameOf(k) }}: <b>{{ fmt(values[s]?.[active] ?? 0) }}</b></p>
      </div>
    </div>
    <ul v-if="showLegend" class="cs-chart__legend">
      <li v-for="(k, s) in keys" :key="k"><span class="cs-chart__swatch" :style="{ background: colorOf(s) }" />{{ nameOf(k) }}</li>
    </ul>
    <details class="cs-chart__data">
      <summary>Show data</summary>
      <table>
        <thead><tr><th scope="col">{{ x }}</th><th v-for="k in keys" :key="k" scope="col">{{ nameOf(k) }}</th></tr></thead>
        <tbody>
          <tr v-for="(label, i) in xLabels" :key="i"><th scope="row">{{ label }}</th><td v-for="(k, s) in keys" :key="k">{{ fmt(values[s]?.[i] ?? 0) }}</td></tr>
        </tbody>
      </table>
    </details>
  </figure>
</template>

<style>
@layer cslug.components {
  .cs-chart { margin: 0; font-family: var(--cs-font); color: var(--cs-fg); }
  .cs-chart__title { margin-bottom: 0.5rem; font-size: 0.875rem; font-weight: 600; }
  .cs-chart__plot { position: relative; }
  .cs-chart__svg { display: block; width: 100%; height: auto; overflow: visible; }
  .cs-chart__grid line { stroke: var(--cs-border); stroke-width: 1; }
  .cs-chart__grid text, .cs-chart__axis text { font-size: 11px; fill: var(--cs-muted-fg); }
  .cs-chart__line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .cs-chart__area { opacity: 0.18; stroke: none; }
  .cs-chart__dot { stroke: var(--cs-bg); stroke-width: 1.5; }
  .cs-chart__bar[data-active] { filter: brightness(1.12); }
  .cs-chart__crosshair { stroke: var(--cs-muted-fg); stroke-dasharray: 3 3; }
  .cs-chart__hit { fill: transparent; }
  .cs-chart__tooltip {
    position: absolute;
    top: 0;
    z-index: 5;
    padding: 0.5rem 0.625rem;
    font-size: 0.75rem;
    background: var(--cs-surface);
    border: 1px solid var(--cs-border);
    border-radius: calc(var(--cs-radius) - 2px);
    box-shadow: var(--cs-shadow-lg);
    pointer-events: none;
    translate: -50% 0;
    white-space: nowrap;
  }
  .cs-chart__tooltip p { display: flex; align-items: center; gap: 0.375rem; margin: 0; }
  .cs-chart__tooltip-title { margin-bottom: 0.25rem !important; font-weight: 600; }
  .cs-chart__swatch { display: inline-block; width: 0.625rem; height: 0.625rem; border-radius: 2px; }
  .cs-chart__legend { display: flex; flex-wrap: wrap; gap: 0.75rem; padding: 0; margin: 0.5rem 0 0; list-style: none; font-size: 0.75rem; color: var(--cs-muted-fg); }
  .cs-chart__legend li { display: inline-flex; align-items: center; gap: 0.375rem; }
  .cs-chart__data { margin-top: 0.25rem; font-size: 0.75rem; color: var(--cs-muted-fg); }
  .cs-chart__data summary { cursor: pointer; }
  .cs-chart__data table { margin-top: 0.5rem; border-collapse: collapse; }
  .cs-chart__data th, .cs-chart__data td { padding: 0.25rem 0.75rem 0.25rem 0; text-align: start; }
}
</style>
