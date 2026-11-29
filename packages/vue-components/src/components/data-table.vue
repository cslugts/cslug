<script setup lang="ts" generic="R extends Record<string, unknown>">
import { useRuntime } from '@cslug/vue'
import { computed, useId } from 'vue'
import type { TableResult } from '../server'
import { formatCell, humanize, listUrl, type TableColumn, valueAt } from '../table'
import Button from './button.vue'
import Icon from './icon.vue'
import Pagination from './pagination.vue'

/**
 * A list driven by the URL: the search box and filters are a GET form, sorting and pages are links, so it works
 * without JavaScript and the back button keeps its state. Feed it `tableQuery()` (`@cslug/vue-components/server`).
 */
const props = withDefaults(
  defineProps<{
    table: TableResult<R>
    columns: TableColumn<R>[]
    /** Checkboxes and a bar for bulk actions (`#bulk`); the ids are posted as `ids[]`. */
    selectable?: boolean
    rowKey?: string
    /** The URL the links and the form keep (default: the current request's). */
    url?: string
    searchPlaceholder?: string
    /** Labels of filter choices, by filter then value (default: the value). */
    filterLabels?: Record<string, Record<string, string>>
    /** Query keys of your own filters (the `#filters` slot): "Reset" clears them too; set means filtered. */
    filterKeys?: string[]
  }>(),
  { rowKey: 'id', searchPlaceholder: 'Search…' },
)
const id = `cs-table-${useId()}`
if (props.selectable) useRuntime('@cslug/vue-components')

const sortHref = (key: string) => {
  const current = props.table.sort
  const next = current?.key === key && current.dir === 'asc' ? `-${key}` : key
  return listUrl({ sort: next }, props.url)
}
const ariaSort = (key: string) =>
  props.table.sort?.key === key ? (props.table.sort.dir === 'asc' ? 'ascending' : 'descending') : undefined
const filterKeys = computed(() => Object.keys(props.table.options.filters))
const slots = defineSlots<Record<string, (props: Record<string, unknown>) => unknown>>()
const hasToolbar = computed(() => props.table.options.searchable || filterKeys.value.length > 0 || !!slots.filters)
// the query keys "Reset" clears, and whether any of them is set
const own = computed(() => props.filterKeys ?? [])
const filtered = computed(
  () =>
    !!props.table.search ||
    Object.keys(props.table.filters).length > 0 ||
    own.value.some((k) => new URL(listUrl({}, props.url), 'http://localhost').searchParams.has(k)),
)
const resetHref = computed(() =>
  listUrl({ q: null, ...Object.fromEntries([...filterKeys.value, ...own.value].map((k) => [k, null])) }, props.url),
)
const first = computed(() => (props.table.meta.total ? (props.table.meta.page - 1) * props.table.meta.perPage + 1 : 0))
const last = computed(() => Math.min(props.table.meta.page * props.table.meta.perPage, props.table.meta.total))
const sortable = (c: TableColumn<R>) => c.sortable && props.table.options.sortable.includes(c.key)
const keyOf = (row: R) => String(valueAt(row, props.rowKey))
// an object, not :class (a bound class renders class="" when empty)
const alignOf = (c: TableColumn<R>) => (c.align ? { class: `cs-table__cell--${c.align}` } : {})
// the toolbar form keeps the sort and the page size; the rest is its own fields
const kept = computed(() => {
  const out: Record<string, string> = {}
  if (props.table.sort) out.sort = `${props.table.sort.dir === 'desc' ? '-' : ''}${props.table.sort.key}`
  return out
})
</script>

<template>
  <div class="cs-table" :data-cs-table="selectable ? id : undefined">
    <form v-if="hasToolbar" class="cs-table__toolbar" method="get" :action="url">
      <input v-for="(v, k) in kept" :key="k" type="hidden" :name="k" :value="v" />
      <label v-if="table.options.searchable" class="cs-table__search">
        <Icon name="search" />
        <span class="cs-sr-only">{{ searchPlaceholder }}</span>
        <input class="cs-input" type="search" name="q" :value="table.search" :placeholder="searchPlaceholder" />
      </label>
      <label v-for="key in filterKeys" :key="key" class="cs-table__filter">
        <span class="cs-sr-only">{{ humanize(key) }}</span>
        <input v-if="table.options.filters[key] === null" class="cs-input" :name="key" :value="table.filters[key] ?? ''"
          :placeholder="humanize(key)" />
        <select v-else class="cs-select" :name="key">
          <option value="">{{ humanize(key) }}: all</option>
          <option v-for="v in table.options.filters[key]" :key="v" :value="v" :selected="table.filters[key] === v">
            {{ filterLabels?.[key]?.[v] ?? v }}
          </option>
        </select>
      </label>
      <slot name="filters" />
      <Button type="submit" variant="outline" size="sm">Apply</Button>
      <a v-if="filtered" class="cs-table__reset" :href="resetHref">Reset</a>
    </form>

    <div v-if="selectable && $slots.bulk" class="cs-table__bulk">
      <!-- empty: the checkboxes and the slot's buttons join it with form="…" (no nested forms: a dialog has its own) -->
      <form :id="`${id}-bulk`" method="post" hidden></form>
      <slot name="bulk" :form="`${id}-bulk`" />
    </div>

    <div class="cs-table__scroll">
      <table class="cs-table__table">
        <thead>
          <tr>
            <th v-if="selectable" class="cs-table__check" scope="col">
              <input type="checkbox" aria-label="Select all" data-cs-select-all />
            </th>
            <th v-for="c in columns" :key="c.key" scope="col" v-bind="alignOf(c)"
              :aria-sort="ariaSort(c.key)">
              <a v-if="sortable(c)" class="cs-table__sort" :href="sortHref(c.key)">
                {{ c.label ?? humanize(c.key) }}
                <Icon :name="table.sort?.key === c.key ? (table.sort.dir === 'asc' ? 'arrow-up' : 'arrow-down') : 'chevron-down'"
                  :class="['cs-table__sort-icon', table.sort?.key === c.key && 'cs-table__sort-icon--on']" />
              </a>
              <template v-else>{{ c.label ?? humanize(c.key) }}</template>
            </th>
            <th v-if="$slots['row-actions']" scope="col"><span class="cs-sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in table.rows" :key="keyOf(row)">
            <td v-if="selectable" class="cs-table__check">
              <input type="checkbox" name="ids[]" :value="keyOf(row)" :form="`${id}-bulk`" aria-label="Select" />
            </td>
            <td v-for="c in columns" :key="c.key" v-bind="alignOf(c)">
              <slot :name="`cell-${c.key}`" :row="row" :value="valueAt(row, c.key)">{{ formatCell(c, row) }}</slot>
            </td>
            <td v-if="$slots['row-actions']" class="cs-table__actions"><slot name="row-actions" :row="row" /></td>
          </tr>
          <tr v-if="!table.rows.length">
            <td :colspan="columns.length + (selectable ? 1 : 0) + ($slots['row-actions'] ? 1 : 0)" class="cs-table__empty">
              <slot name="empty">Nothing here.</slot>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="cs-table__footer">
      <span class="cs-table__count">{{ first }}–{{ last }} of {{ table.meta.total }}</span>
      <Pagination :meta="table.meta" :url="url" />
    </footer>
  </div>
</template>

<style>
@layer cslug.components {
  .cs-table { font-family: var(--cs-font); font-size: 0.875rem; color: var(--cs-fg); }
  .cs-table__toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-bottom: 0.75rem; }
  .cs-table__search { position: relative; display: flex; align-items: center; flex: 1; min-width: 12rem; max-width: 22rem; }
  .cs-table__search .cs-icon { position: absolute; left: 0.625rem; color: var(--cs-muted-fg); }
  .cs-table__search .cs-input { padding-left: 2rem; }
  .cs-table__filter .cs-select { width: auto; }
  .cs-table__reset { color: var(--cs-muted-fg); }
  .cs-table__bulk { display: flex; gap: 0.5rem; margin-bottom: 0.75rem; }
  .cs-table__scroll { overflow-x: auto; border: 1px solid var(--cs-border); border-radius: var(--cs-radius); }
  .cs-table__table { width: 100%; border-collapse: collapse; }
  .cs-table__table th {
    position: sticky;
    top: 0;
    padding: calc(0.625rem * var(--cs-density)) 0.75rem;
    font-weight: 500;
    text-align: start;
    white-space: nowrap;
    color: var(--cs-muted-fg);
    background: var(--cs-muted);
    border-bottom: 1px solid var(--cs-border);
  }
  .cs-table__table td { padding: calc(0.625rem * var(--cs-density)) 0.75rem; border-bottom: 1px solid var(--cs-border); }
  .cs-table__table tbody tr:last-child td { border-bottom: 0; }
  .cs-table__table tbody tr:hover td { background: color-mix(in oklch, var(--cs-muted) 50%, transparent); }
  .cs-table__cell--end { text-align: end; }
  .cs-table__cell--center { text-align: center; }
  .cs-table__check { width: 1%; }
  .cs-table__actions { width: 1%; white-space: nowrap; text-align: end; }
  .cs-table__sort { display: inline-flex; align-items: center; gap: 0.25rem; color: inherit; text-decoration: none; }
  .cs-table__sort:hover { color: var(--cs-fg); }
  .cs-table__sort-icon { opacity: 0.35; }
  .cs-table__sort-icon--on { opacity: 1; }
  .cs-table__empty { padding: 2.5rem 1rem; text-align: center; color: var(--cs-muted-fg); }
  .cs-table__footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; margin-top: 0.75rem; }
  .cs-table__count { color: var(--cs-muted-fg); }
}
</style>
