<script setup lang="ts">
/** The top of a page: breadcrumbs, a title and description, and actions on the right. */
defineProps<{ title: string; description?: string }>()
</script>

<template>
  <header class="cs-page-header">
    <div v-if="$slots.breadcrumbs" class="cs-page-header__crumbs"><slot name="breadcrumbs" /></div>
    <div class="cs-page-header__row">
      <div>
        <h1 class="cs-page-header__title">{{ title }}</h1>
        <p v-if="description" class="cs-page-header__description">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="cs-page-header__actions"><slot name="actions" /></div>
    </div>
  </header>
</template>

<style>
@layer cslug.components {
  .cs-page-header { margin-bottom: calc(1.5rem * var(--cs-density)); font-family: var(--cs-font); }
  .cs-page-header__crumbs { margin-bottom: 0.5rem; }
  .cs-page-header__row { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1rem; }
  .cs-page-header__title { margin: 0; font-size: 1.5rem; font-weight: 600; line-height: 1.25; }
  .cs-page-header__description { margin: 0.375rem 0 0; font-size: 0.9375rem; color: var(--cs-muted-fg); }
  .cs-page-header__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
}
</style>
