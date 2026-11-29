<script setup lang="ts">
/** A titled part of a page, with actions on the right. */
defineProps<{ title?: string; description?: string }>()
</script>

<template>
  <section class="cs-section">
    <header v-if="title || $slots.actions" class="cs-section__header">
      <div>
        <h2 v-if="title" class="cs-section__title">{{ title }}</h2>
        <p v-if="description" class="cs-section__description">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="cs-section__actions"><slot name="actions" /></div>
    </header>
    <slot />
  </section>
</template>

<style>
@layer cslug.components {
  .cs-section { margin-bottom: calc(2rem * var(--cs-density)); font-family: var(--cs-font); }
  .cs-section__header { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; margin-bottom: 1rem; }
  .cs-section__title { margin: 0; font-size: 1.125rem; font-weight: 600; }
  .cs-section__description { margin: 0.25rem 0 0; font-size: 0.875rem; color: var(--cs-muted-fg); }
  .cs-section__actions { display: flex; gap: 0.5rem; }
}
</style>
