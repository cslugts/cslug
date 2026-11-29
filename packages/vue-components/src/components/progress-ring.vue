<script setup lang="ts">
import { useT } from '@cslug/vue'
import { computed } from 'vue'

/** Progress as a ring: `value` from 0 to 1, the percentage (or `label`) in the middle. */
const props = withDefaults(defineProps<{ value: number; label?: string; size?: number; color?: string }>(), {
  size: 72,
})
const { locale } = useT()
const clamped = computed(() => Math.min(1, Math.max(0, props.value)))
const radius = computed(() => props.size / 2 - 5)
const circumference = computed(() => 2 * Math.PI * radius.value)
const text = computed(
  () =>
    props.label ?? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(clamped.value),
)
</script>

<template>
  <svg class="cs-ring" :viewBox="`0 0 ${size} ${size}`" :width="size" :height="size" role="progressbar"
    aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(clamped * 100)" :aria-label="text">
    <circle :cx="size / 2" :cy="size / 2" :r="radius" class="cs-ring__track" />
    <circle :cx="size / 2" :cy="size / 2" :r="radius" class="cs-ring__value" :stroke="color ?? 'var(--cs-primary)'"
      :stroke-dasharray="`${(circumference * clamped).toFixed(2)} ${circumference.toFixed(2)}`"
      :transform="`rotate(-90 ${size / 2} ${size / 2})`" />
    <text :x="size / 2" :y="size / 2" text-anchor="middle" dominant-baseline="central" class="cs-ring__text">{{ text }}</text>
  </svg>
</template>

<style>
@layer cslug.components {
  .cs-ring__track { fill: none; stroke: var(--cs-muted); stroke-width: 6; }
  .cs-ring__value { fill: none; stroke-width: 6; stroke-linecap: round; }
  .cs-ring__text { font-family: var(--cs-font); font-size: 14px; font-weight: 600; fill: var(--cs-fg); }
}
</style>
