<script setup lang="ts">
import type { ValueFormat } from '../charts/format'
import PieChart from './pie-chart.vue'

/** A `PieChart` with a hole showing the total (or `center`). */
const props = defineProps<{
  data: Record<string, unknown>[]
  label: string
  value: string
  size?: number
  colors?: string[]
  format?: ValueFormat
  currency?: string
  title?: string
  center?: string
}>()
</script>

<template>
  <PieChart v-bind="props" donut />
</template>
