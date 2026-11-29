<script setup lang="ts">
import { computed } from 'vue'
import { linear, monotonePath, toNumber } from '../charts/engine'

/** A tiny trend line (no axes), for tables and stat cards. Decorative unless it has a `label`. */
const props = withDefaults(
  defineProps<{ values: unknown[]; width?: number; height?: number; color?: string; label?: string }>(),
  {
    width: 100,
    height: 28,
  },
)
const path = computed(() => {
  const vs = props.values.map(toNumber)
  if (vs.length < 2) return ''
  const x = linear([0, vs.length - 1], [1, props.width - 1])
  const y = linear([Math.min(...vs), Math.max(...vs)], [props.height - 2, 2])
  return monotonePath(vs.map((v, i) => [x(i), Math.min(...vs) === Math.max(...vs) ? props.height / 2 : y(v)]))
})
</script>

<template>
  <svg class="cs-sparkline" :viewBox="`0 0 ${width} ${height}`" :width="width" :height="height"
    :role="label ? 'img' : undefined" :aria-label="label" :aria-hidden="label ? undefined : 'true'">
    <path :d="path" fill="none" :stroke="color ?? 'var(--cs-chart-1)'" stroke-width="1.75" stroke-linecap="round" />
  </svg>
</template>

<style>
@layer cslug.components {
  .cs-sparkline { display: inline-block; vertical-align: middle; overflow: visible; }
}
</style>
