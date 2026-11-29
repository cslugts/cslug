<script setup lang="ts">
import { Card, EmptyState, PageHeader } from '@cslug/vue-components'
import AdminLayout from '../components/admin-layout.vue'

/** Results of the top bar's search: a few records per resource, with a link to the full list. */
defineProps<{
  brand: string
  nav: { label: string; href: string; icon?: string; group?: string }[]
  q: string
  groups: { label: string; href: string; total: number; items: { title: string; href: string }[] }[]
}>()
</script>

<template>
  <AdminLayout :brand="brand" :nav="nav" :title="q ? `Search: ${q}` : 'Search'" :q="q">
    <PageHeader :title="q ? `Results for “${q}”` : 'Search'" />
    <EmptyState v-if="!groups.length" :title="q ? 'Nothing found' : 'Type in the search box above'" icon="search" />
    <Card v-for="g in groups" :key="g.label" :title="g.label" class="cs-admin-search__group">
      <ul class="cs-admin-search__list">
        <li v-for="item in g.items" :key="item.href"><a :href="item.href">{{ item.title }}</a></li>
      </ul>
      <template v-if="g.total > g.items.length" #footer><a :href="g.href">All {{ g.total }}</a></template>
    </Card>
  </AdminLayout>
</template>

<style>
@layer cslug.components {
  .cs-admin-search__group { margin-bottom: 1rem; }
  .cs-admin-search__list { margin: 0; padding-left: 1.25rem; }
  .cs-admin-search__list li { padding: 0.25rem 0; }
}
</style>
