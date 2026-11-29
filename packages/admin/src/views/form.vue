<script setup lang="ts">
import { route, useRequest } from '@cslug/vue'
import { Card, PageHeader } from '@cslug/vue-components'
import AdminLayout from '../components/admin-layout.vue'
import ResourceForm from '../components/resource-form.vue'
import type { FieldSpec } from '../field'

const props = defineProps<{
  brand: string
  nav: { label: string; href: string; icon?: string; group?: string }[]
  resource: { slug: string; label: string; singular: string }
  title: string
  fields: FieldSpec[]
  values: Record<string, unknown>
  /** Labels of the current `belongsTo` values (their combobox shows them). */
  labels: Record<string, string>
  action: string
  method: 'post' | 'put'
  cancel: string
}>()
// after a plain post (before the island hydrated) failed: what was typed, and the errors
const { old, errors } = useRequest()
const initial = { ...props.values, ...Object.fromEntries(Object.entries(old).filter(([k]) => k in props.values)) }
</script>

<template>
  <AdminLayout :brand="brand" :nav="nav" :title="title"
    :crumbs="[{ label: resource.label, href: route(`admin.${resource.slug}.index`) }, { label: title }]">
    <PageHeader :title="title" />
    <Card>
      <!-- an island: fields check themselves on blur (the store/update handler answers); a plain post before it hydrates -->
      <ResourceForm :fields="fields" :values="initial" :errors="errors" :labels="labels" :action="action" :method="method" :cancel="cancel"
        hydrate="load" />
    </Card>
  </AdminLayout>
</template>
