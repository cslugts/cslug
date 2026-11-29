<script setup lang="ts">
defineProps<{ title?: string; description?: string }>()
</script>

<template>
  <section class="cs-card">
    <header v-if="title || description || $slots.header || $slots.actions" class="cs-card__header">
      <slot name="header">
        <div>
          <h3 v-if="title" class="cs-card__title">{{ title }}</h3>
          <p v-if="description" class="cs-card__description">{{ description }}</p>
        </div>
      </slot>
      <div v-if="$slots.actions" class="cs-card__actions"><slot name="actions" /></div>
    </header>
    <div v-if="$slots.default" class="cs-card__body"><slot /></div>
    <footer v-if="$slots.footer" class="cs-card__footer"><slot name="footer" /></footer>
  </section>
</template>

<style>
@layer cslug.components {
  .cs-card {
    display: flex;
    flex-direction: column;
    background: var(--cs-surface);
    color: var(--cs-fg);
    font-family: var(--cs-font);
    border: 1px solid var(--cs-border);
    border-radius: var(--cs-radius);
    box-shadow: var(--cs-shadow);
  }
  .cs-card__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: calc(1.25rem * var(--cs-density)) calc(1.5rem * var(--cs-density)) 0;
  }
  .cs-card__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    line-height: 1.4;
  }
  .cs-card__description {
    margin: 0.25rem 0 0;
    font-size: 0.875rem;
    color: var(--cs-muted-fg);
  }
  .cs-card__actions {
    display: flex;
    gap: 0.5rem;
  }
  .cs-card__body {
    padding: calc(1.25rem * var(--cs-density)) calc(1.5rem * var(--cs-density));
    font-size: 0.875rem;
  }
  .cs-card__footer {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0 calc(1.5rem * var(--cs-density)) calc(1.25rem * var(--cs-density));
  }
}
</style>
