<script setup lang="ts">
import { formatMoney, useT } from '@cslug/vue'
import { BarChart, Card, DonutChart, LineChart, StatCard } from '@cslug/vue-components'
import type { MetricResult } from '../metrics'

/** One metric: a stat card, a line or bar chart, a donut, or a small table. */
const props = defineProps<{ metric: MetricResult }>()
const { locale } = useT()
const fmt = (v: number) => {
  const m = props.metric as { format?: string; currency?: string }
  if (m.format === 'money' && m.currency) return formatMoney(Math.round(v) as never, m.currency)
  if (m.format === 'percent')
    return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(v)
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(v)
}
</script>

<template>
  <StatCard v-if="metric.kind === 'value'" :label="metric.label" :value="fmt(metric.value)" :trend="metric.trend"
    :hint="metric.hint" />
  <Card v-else :title="metric.label" class="cs-admin-metric">
    <template v-if="metric.kind === 'trend'">
      <BarChart v-if="metric.chart === 'bar'" :data="metric.data" x="x" y="y" :labels="{ y: metric.label }" :height="200"
        :format="metric.format === 'money' ? 'money' : 'number'" :currency="metric.currency" />
      <LineChart v-else :data="metric.data" x="x" y="y" :labels="{ y: metric.label }" :height="200"
        :format="metric.format === 'money' ? 'money' : 'number'" :currency="metric.currency" />
    </template>
    <DonutChart v-else-if="metric.kind === 'partition'" :data="metric.data" label="label" value="value" :size="160"
      :format="metric.format === 'money' ? 'money' : 'number'" :currency="metric.currency" />
    <table v-else-if="metric.kind === 'table'" class="cs-admin-metric__table">
      <thead><tr><th v-for="c in metric.columns" :key="c" scope="col">{{ c }}</th></tr></thead>
      <tbody>
        <tr v-for="(row, i) in metric.rows" :key="i"><td v-for="c in metric.columns" :key="c">{{ row[c] }}</td></tr>
      </tbody>
    </table>
  </Card>
</template>

<style>
@layer cslug.components {
  .cs-admin-metric__table { width: 100%; font-size: 0.8125rem; border-collapse: collapse; }
  .cs-admin-metric__table th { text-align: start; font-weight: 500; color: var(--cs-muted-fg); }
  .cs-admin-metric__table th, .cs-admin-metric__table td { padding: 0.375rem 0.5rem 0.375rem 0; border-bottom: 1px solid var(--cs-border); }
}
</style>
