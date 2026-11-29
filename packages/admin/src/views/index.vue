<script setup lang="ts">
import { route } from '@cslug/vue'
import {
  Button,
  DataTable,
  DropdownMenu,
  EmptyState,
  MenuItem,
  PageHeader,
  type TableColumn,
  type TableResult,
} from '@cslug/vue-components'
import { computed } from 'vue'
import AdminLayout from '../components/admin-layout.vue'
import { displayValue } from '../display'
import type { FieldSpec } from '../field'

type Row = Record<string, unknown> & { __key: string; __can: { view: boolean; update: boolean; delete: boolean } }
const props = defineProps<{
  brand: string
  nav: { label: string; href: string; icon?: string; group?: string }[]
  resource: { slug: string; label: string; singular: string }
  fields: FieldSpec[]
  table: TableResult<Row>
  canCreate: boolean
}>()
const columns = computed<TableColumn<Row>[]>(() =>
  props.fields.map((f) => ({
    key: f.name,
    label: f.label,
    sortable: f.sortable,
    align: f.type === 'number' || f.type === 'money' ? 'end' : undefined,
    format: (value: unknown) => displayValue(f, value),
  })),
)
const idField = computed(() => props.fields.find((f) => f.type === 'id')?.name)
const at = (action: string, id?: string) => route(`admin.${props.resource.slug}.${action}`, id ? { id } : {})
</script>

<template>
  <AdminLayout :brand="brand" :nav="nav" :title="resource.label">
    <PageHeader :title="resource.label" :description="`${table.meta.total} in all`">
      <template v-if="canCreate" #actions>
        <Button :href="at('create')">New {{ resource.singular.toLowerCase() }}</Button>
      </template>
    </PageHeader>
    <DataTable :table="table" :columns="columns" row-key="__key">
      <template v-if="idField" #[`cell-${idField}`]="{ row }">
        <a v-if="row.__can.view" :href="at('show', row.__key)">{{ row[idField as string] }}</a>
        <span v-else>{{ row[idField as string] }}</span>
      </template>
      <template #row-actions="{ row }">
        <DropdownMenu label="Actions" variant="ghost" align="end">
          <MenuItem v-if="row.__can.view" :href="at('show', row.__key)" icon="eye">View</MenuItem>
          <MenuItem v-if="row.__can.update" :href="at('edit', row.__key)" icon="pencil">Edit</MenuItem>
          <MenuItem v-if="row.__can.delete" :action="at('destroy', row.__key)" method="delete" icon="trash-2" variant="danger">Delete</MenuItem>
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
