<script setup lang="ts">
import type { CartesianChartProps } from '../charts/types'
import Chart from './chart.vue'

/** A bar chart, drawn as SVG on the server; hydrate it (`hydrate="visible"`) for a tooltip and a crosshair. */
const props = withDefaults(
  defineProps<
    CartesianChartProps & {
      /** Bars along the y axis, labels on the left. */
      horizontal?: boolean
    }
  >(),
  { legend: undefined },
)
</script>

<template>
  <Chart kind="bar" v-bind="props" />
</template>
