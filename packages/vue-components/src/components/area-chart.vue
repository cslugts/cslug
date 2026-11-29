<script setup lang="ts">
import type { CartesianChartProps } from '../charts/types'
import Chart from './chart.vue'

/** A area chart, drawn as SVG on the server; hydrate it (`hydrate="visible"`) for a tooltip and a crosshair. */
const props = withDefaults(
  defineProps<
    CartesianChartProps & {
      /** `smooth` (default; never overshoots the points) or `linear`. */
      curve?: 'linear' | 'smooth'
    }
  >(),
  { legend: undefined },
)
</script>

<template>
  <Chart kind="area" v-bind="props" />
</template>
