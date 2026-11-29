<script setup lang="ts">
import { inject } from 'vue'
import Icon from './icon.vue'

defineProps<{ title: string; open?: boolean }>()
// the accordion's group name: browsers keep one <details name> of a group open
const name = inject<string | undefined>('cs-accordion', undefined)
</script>

<template>
  <details class="cs-accordion__item" :name="name" :open="open">
    <summary class="cs-accordion__summary">
      <span>{{ title }}</span>
      <Icon name="chevron-down" class="cs-accordion__chevron" />
    </summary>
    <div class="cs-accordion__content"><slot /></div>
  </details>
</template>

<style>
@layer cslug.components {
  .cs-accordion__item { border-bottom: 1px solid var(--cs-border); }
  .cs-accordion__summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: calc(0.875rem * var(--cs-density)) 0;
    font-size: 0.9375rem;
    font-weight: 500;
    cursor: pointer;
    list-style: none;
  }
  .cs-accordion__summary::-webkit-details-marker { display: none; }
  .cs-accordion__summary:hover { text-decoration: underline; text-underline-offset: 3px; }
  .cs-accordion__summary:focus-visible { outline: 2px solid var(--cs-ring); outline-offset: 2px; }
  .cs-accordion__chevron { color: var(--cs-muted-fg); transition: rotate 0.15s; }
  .cs-accordion__item[open] .cs-accordion__chevron { rotate: 180deg; }
  .cs-accordion__content { padding-bottom: calc(1rem * var(--cs-density)); font-size: 0.875rem; color: var(--cs-fg); }
}
</style>
