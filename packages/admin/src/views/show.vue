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
}>()
const at = (action: string) =>
  route(`admin.${props.resource.slug}.${action}`, action === 'index' ? {} : { id: props.id })
const items = computed(() =>
  props.fields.map((f) => ({ key: f.name, label: f.label, value: displayValue(f, props.row[f.name]) })),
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
  </AdminLayout>
</template>
