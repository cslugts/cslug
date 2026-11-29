<script setup lang="ts">
import { Grid, PageHeader } from '@cslug/vue-components'
import AdminLayout from '../components/admin-layout.vue'
import MetricCard from '../components/metric-card.vue'
import type { MetricResult } from '../metrics'

/** A dashboard: its metrics in a grid (numbers first, charts and tables below). */
defineProps<{
  brand: string
  nav: { label: string; href: string; icon?: string; group?: string }[]
  title: string
  values: MetricResult[]
  panels: MetricResult[]
}>()
</script>

<template>
  <AdminLayout :brand="brand" :nav="nav" :title="title">
    <PageHeader :title="title" />
    <Grid v-if="values.length" cols="1 sm:2 xl:4" class="cs-admin-dashboard__values">
      <MetricCard v-for="m in values" :key="m.label" :metric="m" />
    </Grid>
    <Grid v-if="panels.length" cols="1 lg:2">
      <MetricCard v-for="m in panels" :key="m.label" :metric="m" />
    </Grid>
  </AdminLayout>
</template>

<style>
@layer cslug.components {
  .cs-admin-dashboard__values { margin-bottom: 1rem; }
}
</style>
