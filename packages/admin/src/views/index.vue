<script setup lang="ts">
import { route } from '@cslug/vue'
import {
  Button,
  DataTable,
  DropdownMenu,
  EmptyState,
  Grid,
  MenuItem,
  PageHeader,
  type TableColumn,
  type TableResult,
} from '@cslug/vue-components'
import { computed } from 'vue'
import type { ActionSpec } from '../actions'
import ActionButton from '../components/action-button.vue'
import AdminLayout from '../components/admin-layout.vue'
import MetricCard from '../components/metric-card.vue'
import { displayValue } from '../display'
import type { FieldSpec } from '../field'
import type { FilterSpec } from '../filters'
import type { MetricResult } from '../metrics'

type Row = Record<string, unknown> & { __key: string; __can: { view: boolean; update: boolean; delete: boolean } }
const props = defineProps<{
  brand: string
  nav: { label: string; href: string; icon?: string; group?: string }[]
  resource: { slug: string; label: string; singular: string }
  fields: FieldSpec[]
  table: TableResult<Row>
  canCreate: boolean
  filters: FilterSpec[]
  views: { name: string; href: string; active: boolean }[]
  actions: ActionSpec[]
  metrics: MetricResult[]
}>()
const filterKeys = computed(() =>
  props.filters.flatMap((f) => (f.kind === 'dateRange' ? [`${f.key}_from`, `${f.key}_to`] : [f.key])),
)
/** A slot's row (DataTable's slots do not carry the row type). */
const rowOf = (row: unknown) => row as Row
const columns = computed<TableColumn<Row>[]>(() =>
  props.fields.map((f) => ({
    key: f.name,
    label: f.label,
    sortable: f.sortable,
    align: f.type === 'number' || f.type === 'money' ? 'end' : undefined,
    format: (value: unknown, row: Row) =>
      f.type === 'belongsTo' ? String(row[`${f.name}__label`] ?? displayValue(f, value)) : displayValue(f, value),
  })),
)
const idField = computed(() => props.fields.find((f) => f.type === 'id')?.name)
const at = (action: string, id?: string, name?: string) =>
  route(`admin.${props.resource.slug}.${action}`, { ...(id ? { id } : {}), ...(name ? { action: name } : {}) })
</script>

<template>
  <AdminLayout :brand="brand" :nav="nav" :title="resource.label">
    <PageHeader :title="resource.label" :description="`${table.meta.total} in all`">
      <template v-if="canCreate" #actions>
        <Button :href="at('create')">New {{ resource.singular.toLowerCase() }}</Button>
      </template>

    </PageHeader>
    <Grid v-if="metrics.length" cols="1 sm:2 xl:4" class="cs-admin__metrics">
      <MetricCard v-for="m in metrics" :key="m.label" :metric="m" />
    </Grid>
    <nav v-if="views.length" class="cs-admin__views" aria-label="Saved views">
      <Button :href="at('index')" size="sm" :variant="views.some((v) => v.active) ? 'ghost' : 'secondary'">All</Button>
      <Button v-for="v in views" :key="v.name" :href="v.href" size="sm" :variant="v.active ? 'secondary' : 'ghost'"
        :aria-current="v.active ? 'page' : undefined">{{ v.name }}</Button>
    </nav>
    <DataTable :table="table" :columns="columns" row-key="__key" :selectable="actions.length > 0" :filter-keys="filterKeys">
      <template v-if="filters.length" #filters>
        <template v-for="f in filters" :key="f.key">
          <label v-if="f.kind === 'dateRange'" class="cs-admin__range">
            <span class="cs-admin__range-label">{{ f.label }}</span>
            <input class="cs-input" type="date" :name="`${f.key}_from`" :value="f.from" :aria-label="`${f.label} from`" />
            <span aria-hidden="true">–</span>
            <input class="cs-input" type="date" :name="`${f.key}_to`" :value="f.to" :aria-label="`${f.label} to`" />
          </label>
          <span v-else-if="f.kind === 'belongsTo'">
            <input v-if="f.value" type="hidden" :name="f.key" :value="f.value" />
          </span>
          <label v-else>
            <span class="cs-sr-only">{{ f.label }}</span>
            <select class="cs-select cs-admin__filter" :name="f.key">
              <option value="">{{ f.label }}: all</option>
              <option v-for="o in f.options" :key="o.value" :value="o.value" :selected="f.value === o.value">{{ o.label }}</option>
            </select>
          </label>
        </template>
      </template>
      <template v-if="actions.length" #bulk="{ form }">
        <ActionButton v-for="a in actions" :key="a.name" :action="a" :url="at('action', undefined, a.name)" :form="form as string" />
      </template>
      <template v-if="idField" #[`cell-${idField}`]="{ row }">
        <a v-if="rowOf(row).__can.view" :href="at('show', rowOf(row).__key)">{{ rowOf(row)[idField as string] }}</a>
        <span v-else>{{ rowOf(row)[idField as string] }}</span>
      </template>
      <template #row-actions="{ row }">
        <DropdownMenu label="Actions" variant="ghost" align="end">
          <MenuItem v-if="rowOf(row).__can.view" :href="at('show', rowOf(row).__key)" icon="eye">View</MenuItem>
          <MenuItem v-if="rowOf(row).__can.update" :href="at('edit', rowOf(row).__key)" icon="pencil">Edit</MenuItem>
          <MenuItem v-if="rowOf(row).__can.delete" :action="at('destroy', rowOf(row).__key)" method="delete" icon="trash-2" variant="danger">Delete</MenuItem>
        </DropdownMenu>
      </template>
      <template #empty>
        <EmptyState :title="`No ${resource.label.toLowerCase()} yet`">
          <Button v-if="canCreate" :href="at('create')" variant="outline">New {{ resource.singular.toLowerCase() }}</Button>
        </EmptyState>
      </template>
    </DataTable>
  </AdminLayout>
</template>

<style>
@layer cslug.components {
  .cs-admin__metrics { margin-bottom: 1rem; }
  .cs-admin__views { display: flex; flex-wrap: wrap; gap: 0.25rem; margin-bottom: 0.75rem; }
  .cs-admin__filter { width: auto; }
  .cs-admin__range { display: inline-flex; align-items: center; gap: 0.375rem; }
  .cs-admin__range .cs-input { width: auto; }
  .cs-admin__range-label { font-size: 0.8125rem; color: var(--cs-muted-fg); }
}
</style>
