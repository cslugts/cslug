<script setup lang="ts">
import Icon from './icon.vue'

/** Where the page is: `items` from the top; the last one is the current page. */
defineProps<{ items: { label: string; href?: string }[]; label?: string }>()
</script>

<template>
  <nav class="cs-breadcrumbs" :aria-label="label ?? 'Breadcrumb'">
    <ol>
      <li v-for="(item, i) in items" :key="i">
        <a v-if="item.href && i < items.length - 1" :href="item.href">{{ item.label }}</a>
        <span v-else :aria-current="i === items.length - 1 ? 'page' : undefined">{{ item.label }}</span>
        <Icon v-if="i < items.length - 1" name="chevron-right" class="cs-breadcrumbs__sep" />
      </li>
    </ol>
  </nav>
</template>

<style>
@layer cslug.components {
  .cs-breadcrumbs ol { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem; padding: 0; margin: 0; list-style: none; }
  .cs-breadcrumbs li { display: inline-flex; align-items: center; gap: 0.375rem; font-family: var(--cs-font); font-size: 0.875rem; color: var(--cs-muted-fg); }
  .cs-breadcrumbs a { color: inherit; text-decoration: none; }
  .cs-breadcrumbs a:hover { color: var(--cs-fg); }
  .cs-breadcrumbs [aria-current='page'] { color: var(--cs-fg); font-weight: 500; }
  .cs-breadcrumbs__sep { opacity: 0.6; }
}
</style>
