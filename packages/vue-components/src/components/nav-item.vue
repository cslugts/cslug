<script setup lang="ts">
import { useRequest } from '@cslug/vue'
import { computed } from 'vue'
import type { IconName } from '../lib'
import Icon from './icon.vue'

/** A link of the sidebar. It is marked current when the request's path is its `href` (or below it, unless `exact`). */
const props = withDefaults(
  defineProps<{ href: string; icon?: IconName; active?: boolean; exact?: boolean; badge?: string | number }>(),
  // not false: without `active`, the request's path decides
  { active: undefined },
)
let path = ''
try {
  path = new URL(useRequest().url, 'http://localhost').pathname
} catch {
  path = typeof location !== 'undefined' ? location.pathname : ''
}
const current = computed(() => {
  if (props.active !== undefined) return props.active
  const target = new URL(props.href, 'http://localhost').pathname.replace(/\/$/, '') || '/'
  const here = path.replace(/\/$/, '') || '/'
  return here === target || (!props.exact && target !== '/' && here.startsWith(`${target}/`))
})
</script>

<template>
  <a :href="href" :class="['cs-nav-item', current && 'cs-nav-item--current']" :aria-current="current ? 'page' : undefined">
    <Icon v-if="icon" :name="icon" size="1.125rem" />
    <span class="cs-nav__label"><slot /></span>
    <span v-if="badge !== undefined" class="cs-nav-item__badge cs-nav__label">{{ badge }}</span>
  </a>
</template>

<style>
@layer cslug.components {
  .cs-nav-item {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    padding: calc(0.5rem * var(--cs-density)) 0.625rem;
    font-size: 0.875rem;
    color: var(--cs-muted-fg);
    text-decoration: none;
    white-space: nowrap;
    border-radius: calc(var(--cs-radius) - 2px);
  }
  .cs-nav-item:hover { color: var(--cs-fg); background: var(--cs-accent); }
  .cs-nav-item--current { color: var(--cs-fg); font-weight: 500; background: var(--cs-accent); }
  .cs-nav-item:focus-visible { outline: 2px solid var(--cs-ring); outline-offset: -2px; }
  .cs-nav-item__badge { margin-left: auto; padding: 0 0.375rem; font-size: 0.75rem; background: var(--cs-muted); border-radius: 999px; }
}
</style>
