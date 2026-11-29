<script setup lang="ts">
import { route } from '@cslug/vue'
import { Button, Card, ConfirmDialog, DescriptionList, PageHeader } from '@cslug/vue-components'
import { computed } from 'vue'
import type { ActionSpec } from '../actions'
import ActionButton from '../components/action-button.vue'
import AdminLayout from '../components/admin-layout.vue'
import { displayValue } from '../display'
import type { FieldSpec } from '../field'

const props = defineProps<{
  brand: string
  nav: { label: string; href: string; icon?: string; group?: string }[]
  resource: { slug: string; label: string; singular: string }
  title: string
  id: string
  fields: FieldSpec[]
  row: Record<string, unknown>
  canUpdate: boolean
  canDelete: boolean
  actions: ActionSpec[]
  relations: { label: string; total: number; items: { title: string; href: string }[]; href?: string }[]
}>()
const at = (action: string) =>
  route(`admin.${props.resource.slug}.${action}`, action === 'index' ? {} : { id: props.id })
// a belongsTo field shows the related record's title, linked
const items = computed(() =>
  props.fields.map((f) =>
    f.type === 'belongsTo'
      ? {
          key: f.name,
          label: f.label,
          value: String(props.row[`${f.name}__label`] ?? displayValue(f, props.row[f.name])),
          href: props.row[`${f.name}__href`] as string | undefined,
        }
      : { key: f.name, label: f.label, value: displayValue(f, props.row[f.name]) },
  ),
)
</script>

<template>
  <AdminLayout :brand="brand" :nav="nav" :title="title"
    :crumbs="[{ label: resource.label, href: at('index') }, { label: title }]">
    <PageHeader :title="title">
      <template #actions>
        <ActionButton v-for="a in actions" :key="a.name" :action="a" :id="id"
          :url="route(`admin.${resource.slug}.action`, { action: a.name })" />
        <Button v-if="canUpdate" :href="at('edit')" variant="outline">Edit</Button>
        <ConfirmDialog v-if="canDelete" :title="`Delete this ${resource.singular.toLowerCase()}?`" :action="at('destroy')"
          method="delete" confirm="Delete" variant="danger">
          <template #trigger><Button variant="danger">Delete</Button></template>
          It cannot be undone.
        </ConfirmDialog>
      </template>
    </PageHeader>
    <Card><DescriptionList :items="items" /></Card>
    <!-- hasMany fields: the first related records, the total, the filtered list -->
    <Card v-for="rel in relations" :key="rel.label" :title="rel.label" :description="`${rel.total} in all`"
      class="cs-admin__relation">
      <ul v-if="rel.items.length" class="cs-admin__relation-list">
        <li v-for="item in rel.items" :key="item.href"><a :href="item.href">{{ item.title }}</a></li>
      </ul>
      <p v-else class="cs-admin__relation-empty">None yet.</p>
      <template v-if="rel.href && rel.total > rel.items.length" #footer><a :href="rel.href">All {{ rel.total }}</a></template>
    </Card>
  </AdminLayout>
</template>

<style>
@layer cslug.components {
  .cs-admin__relation { margin-top: 1rem; }
  .cs-admin__relation-list { margin: 0; padding-left: 1.25rem; }
  .cs-admin__relation-list li { padding: 0.2rem 0; }
  .cs-admin__relation-empty { margin: 0; color: var(--cs-muted-fg); }
}
</style>
