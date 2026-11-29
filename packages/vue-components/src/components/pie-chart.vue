<script setup lang="ts">
import { useT } from '@cslug/vue'
import { computed, useId } from 'vue'
import { arcPath, toNumber } from '../charts/engine'
import { formatValue, type ValueFormat } from '../charts/format'

/** Shares of a whole: one slice per row (`label`, `value`); `donut` leaves the middle for the total. */
const props = withDefaults(
  defineProps<{
    data: Record<string, unknown>[]
    label: string
    value: string
    donut?: boolean
    size?: number
    colors?: string[]
    format?: ValueFormat
    currency?: string
    title?: string
    /** The text in the middle of a donut (default: the total). */
    center?: string
  }>(),
  { size: 200 },
)
const { locale } = useT()
const id = `cs-pie-${useId()}`
const total = computed(() => props.data.reduce((sum, row) => sum + Math.max(0, toNumber(row[props.value])), 0))
const fmt = (v: number) => formatValue(v, props.format, locale, props.currency)
const pct = (v: number) =>
  new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
    total.value ? v / total.value : 0,
  )
const slices = computed(() => {
  const c = props.size / 2
  let angle = 0
  return props.data.map((row, i) => {
    const v = Math.max(0, toNumber(row[props.value]))
    const start = angle
    angle += total.value ? (v / total.value) * Math.PI * 2 : 0
    return {
      label: String(row[props.label] ?? ''),
      value: v,
      color: props.colors?.[i] ?? `var(--cs-chart-${(i % 8) + 1})`,
      d: v ? arcPath(c, c, c - 2, props.donut ? (c - 2) * 0.62 : 0, start, angle) : '',
    }
  })
})
</script>

<template>
  <figure class="cs-chart cs-pie" :aria-labelledby="title ? `${id}-title` : undefined">
    <figcaption v-if="title" :id="`${id}-title`" class="cs-chart__title">{{ title }}</figcaption>
    <div class="cs-pie__body">
      <svg class="cs-pie__svg" :viewBox="`0 0 ${size} ${size}`" :width="size" :height="size" role="img"
        :aria-label="title ?? slices.map((s) => `${s.label} ${pct(s.value)}`).join(', ')">
        <path v-for="(s, i) in slices" :key="i" class="cs-pie__slice" :d="s.d" :fill="s.color">
          <title>{{ s.label }}: {{ fmt(s.value) }} ({{ pct(s.value) }})</title>
        </path>
        <text v-if="donut" class="cs-pie__center" :x="size / 2" :y="size / 2" text-anchor="middle" dominant-baseline="middle">
          {{ center ?? fmt(total) }}
        </text>
      </svg>
      <ul class="cs-chart__legend cs-pie__legend">
        <li v-for="(s, i) in slices" :key="i"><span class="cs-chart__swatch" :style="{ background: s.color }" />{{ s.label }}
          <span class="cs-pie__pct">{{ pct(s.value) }}</span></li>
      </ul>
    </div>
  </figure>
</template>

<style>
@layer cslug.components {
  .cs-pie__body { display: flex; flex-wrap: wrap; align-items: center; gap: 1.5rem; }
  .cs-pie__svg { max-width: 100%; height: auto; }
  .cs-pie__slice { stroke: var(--cs-bg); stroke-width: 1.5; }
  .cs-pie__center { font-size: 18px; font-weight: 600; fill: var(--cs-fg); }
  .cs-pie__legend { flex-direction: column; gap: 0.375rem; margin: 0; }
  .cs-pie__pct { margin-left: 0.25rem; color: var(--cs-fg); font-weight: 500; }
}
</style>
