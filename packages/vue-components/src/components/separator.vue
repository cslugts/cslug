<script setup lang="ts">
withDefaults(
  defineProps<{
    orientation?: 'horizontal' | 'vertical'
    /** Only visual (default): hidden from screen readers. */
    decorative?: boolean
  }>(),
  { orientation: 'horizontal', decorative: true },
)
</script>

<template>
  <div
    :class="['cs-separator', `cs-separator--${orientation}`]"
    :role="decorative ? 'none' : 'separator'"
    :aria-orientation="decorative ? undefined : orientation"
  />
</template>

<style>
@layer cslug.components {
  .cs-separator { flex-shrink: 0; background: var(--cs-border); }
  .cs-separator--horizontal { width: 100%; height: 1px; margin: 1rem 0; }
  .cs-separator--vertical { align-self: stretch; width: 1px; margin: 0 0.5rem; }
}
</style>
