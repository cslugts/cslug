<script setup lang="ts">
import { formatMoney, useT } from '@cslug/vue'
import { computed } from 'vue'
import { formatValue, type ValueFormat } from '../charts/format'
import Icon from './icon.vue'
import Sparkline from './sparkline.vue'

/** A key figure: its label, the value (a number or `Money`), the change in percent, a sparkline. */
const props = defineProps<{
  label: string
  value: number | bigint | { amount: unknown; currency: string } | string
  /** Change in percent (12.5 = +12.5 %); green up, red down (or the reverse with `invert`). */
  trend?: number | null
  invert?: boolean
  spark?: unknown[]
  format?: ValueFormat
  currency?: string
  /** What the trend compares with ("vs last month"). */
  hint?: string
}>()
const { locale } = useT()
const text = computed(() => {
  const v = props.value
  // a Money (or { amount, currency }): the amount in minor units and its currency
  if (v && typeof v === 'object') return formatMoney(v.amount as never, v.currency)
  if (typeof v === 'string') return v
  return formatValue(Number(v), props.format, locale, props.currency)
})
const good = computed(() => (props.trend ?? 0) * (props.invert ? -1 : 1) >= 0)
const trendText = computed(() =>
  props.trend === undefined || props.trend === null
    ? ''
    : `${props.trend > 0 ? '+' : ''}${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(props.trend)}%`,
)
</script>

<template>
  <div class="cs-stat">
    <p class="cs-stat__label">{{ label }}</p>
    <p class="cs-stat__value">{{ text }}</p>
    <p v-if="trendText || hint" class="cs-stat__meta">
      <span v-if="trendText" :class="['cs-stat__trend', good ? 'cs-stat__trend--good' : 'cs-stat__trend--bad']">
        <Icon :name="(trend ?? 0) >= 0 ? 'trending-up' : 'trending-down'" />{{ trendText }}
      </span>
      <span v-if="hint" class="cs-stat__hint">{{ hint }}</span>
    </p>
    <Sparkline v-if="spark?.length" :values="spark" :width="120" :height="32" class="cs-stat__spark"
      :color="good ? 'var(--cs-success)' : 'var(--cs-danger)'" />
  </div>
</template>

<style>
@layer cslug.components {
  .cs-stat {
    position: relative;
    padding: calc(1.125rem * var(--cs-density)) calc(1.25rem * var(--cs-density));
    font-family: var(--cs-font);
    color: var(--cs-fg);
    background: var(--cs-surface);
    border: 1px solid var(--cs-border);
    border-radius: var(--cs-radius);
  }
  .cs-stat__label { margin: 0; font-size: 0.8125rem; color: var(--cs-muted-fg); }
  .cs-stat__value { margin: 0.25rem 0 0; font-size: 1.625rem; font-weight: 600; letter-spacing: -0.01em; }
  .cs-stat__meta { display: flex; align-items: center; gap: 0.5rem; margin: 0.375rem 0 0; font-size: 0.75rem; }
  .cs-stat__trend { display: inline-flex; align-items: center; gap: 0.25rem; font-weight: 500; }
  .cs-stat__trend--good { color: var(--cs-success); }
  .cs-stat__trend--bad { color: var(--cs-danger); }
  .cs-stat__hint { color: var(--cs-muted-fg); }
  .cs-stat__spark { position: absolute; right: 1rem; bottom: 1rem; }
}
</style>
