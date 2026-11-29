<script setup lang="ts">
import { useRequest } from '@cslug/vue'
import { computed } from 'vue'
import Icon from './icon.vue'

/**
 * Page links for a list: pass a repository `Page` (or its `meta`). Links keep the current query string and set
 * `?page=` (or `param`), so filters and sorting survive. No script.
 */
const props = withDefaults(
  defineProps<{
    page?: { meta: { page: number; lastPage: number } }
    meta?: { page: number; lastPage: number }
    /** The URL the links are built on (default: the current request's). */
    url?: string
    param?: string
    label?: string
  }>(),
  { param: 'page', label: 'Pagination' },
)

let base = props.url
if (!base) {
  try {
    base = typeof location !== 'undefined' ? location.href : useRequest().url
  } catch {
    base = '/'
  }
}
const meta = computed(() => props.meta ?? props.page?.meta ?? { page: 1, lastPage: 1 })
const href = (n: number) => {
  const u = new URL(base as string, 'http://localhost')
  if (n === 1) u.searchParams.delete(props.param)
  else u.searchParams.set(props.param, String(n))
  return `${u.pathname}${u.search}`
}
/** 1 … 4 5 [6] 7 8 … 20 */
const pages = computed(() => {
  const { page, lastPage } = meta.value
  const out: (number | '…')[] = []
  for (let n = 1; n <= lastPage; n++) {
    if (n === 1 || n === lastPage || Math.abs(n - page) <= 1) out.push(n)
    else if (out[out.length - 1] !== '…') out.push('…')
  }
  return out
})
</script>

<template>
  <nav v-if="meta.lastPage > 1" class="cs-pagination" :aria-label="label">
    <a v-if="meta.page > 1" class="cs-pagination__link" :href="href(meta.page - 1)" rel="prev" aria-label="Previous page">
      <Icon name="chevron-left" />
    </a>
    <span v-else class="cs-pagination__link" aria-disabled="true"><Icon name="chevron-left" /></span>
    <template v-for="(p, i) in pages" :key="i">
      <span v-if="p === '…'" class="cs-pagination__gap">…</span>
      <a v-else-if="p !== meta.page" class="cs-pagination__link" :href="href(p)">{{ p }}</a>
      <span v-else class="cs-pagination__link cs-pagination__link--current" aria-current="page">{{ p }}</span>
    </template>
    <a v-if="meta.page < meta.lastPage" class="cs-pagination__link" :href="href(meta.page + 1)" rel="next"
      aria-label="Next page"><Icon name="chevron-right" /></a>
    <span v-else class="cs-pagination__link" aria-disabled="true"><Icon name="chevron-right" /></span>
  </nav>
</template>

<style>
@layer cslug.components {
  .cs-pagination { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; font-family: var(--cs-font); font-size: 0.875rem; }
  .cs-pagination__link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: calc(2.25rem * var(--cs-density));
    height: calc(2.25rem * var(--cs-density));
    padding: 0 0.5rem;
    color: var(--cs-fg);
    text-decoration: none;
    border: 1px solid transparent;
    border-radius: calc(var(--cs-radius) - 2px);
  }
  a.cs-pagination__link:hover { background: var(--cs-accent); }
  .cs-pagination__link--current { border-color: var(--cs-border); font-weight: 600; }
  .cs-pagination__link[aria-disabled='true'] { color: var(--cs-muted-fg); opacity: 0.5; }
  .cs-pagination__gap { padding: 0 0.25rem; color: var(--cs-muted-fg); }
}
</style>
