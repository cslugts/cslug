<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: string
    /** Read by screen readers; '' when the spinner sits in a labelled control (a busy button). */
    label?: string
  }>(),
  { size: '1.25rem', label: 'Loading' },
)
</script>

<template>
  <span class="cs-spinner" :role="label ? 'status' : undefined" :aria-hidden="label ? undefined : 'true'">
    <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
      stroke-linecap="round" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
    <span v-if="label" class="cs-sr-only">{{ label }}</span>
  </span>
</template>

<style>
@layer cslug.components {
  .cs-spinner {
    display: inline-flex;
    line-height: 0;
  }
  .cs-spinner svg {
    animation: cs-spin 0.8s linear infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .cs-spinner svg {
      animation-duration: 2.4s;
    }
  }
}
</style>
