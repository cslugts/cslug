<script setup lang="ts">
/** A heading over some `NavItem`s. */
defineProps<{ title: string }>()
</script>

<template>
  <div class="cs-nav-group" role="group" :aria-label="title">
    <p class="cs-nav-group__title">{{ title }}</p>
    <slot />
  </div>
</template>

<style>
@layer cslug.components {
  .cs-nav-group { display: flex; flex-direction: column; gap: 0.125rem; margin-top: 1rem; }
  .cs-nav-group__title { margin: 0 0 0.25rem; padding: 0 0.625rem; font-size: 0.75rem; font-weight: 500; color: var(--cs-muted-fg); text-transform: uppercase; letter-spacing: 0.04em; }
}
</style>
