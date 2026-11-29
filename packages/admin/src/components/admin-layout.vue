<script setup lang="ts">
import { Assets, route, useRequest } from '@cslug/vue'
import { AppShell, Breadcrumbs, NavGroup, NavItem, ThemeScript, ThemeToggle, Toaster } from '@cslug/vue-components'
import { computed } from 'vue'

/** The frame of every page of the panel: the sidebar of resources, the top bar, toasts. */
const props = defineProps<{
  brand: string
  nav: { label: string; href: string; icon?: string; group?: string }[]
  title: string
  crumbs?: { label: string; href?: string }[]
  /** The search box's text (the search page). */
  q?: string
}>()
const { locale } = useRequest()
const groups = computed(() => {
  const out: { title?: string; items: typeof props.nav }[] = []
  for (const item of props.nav) {
    const g = out.find((x) => x.title === item.group)
    if (g) g.items.push(item)
    else out.push({ title: item.group, items: [item] })
  }
  return out
})
</script>

<template>
  <html :lang="locale">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{{ title }} · {{ brand }}</title>
      <ThemeScript />
      <Assets entry="client" />
    </head>
    <body class="cs-compact">
      <AppShell :title="title">
        <template #brand>{{ brand }}</template>
        <template #nav>
          <template v-for="g in groups" :key="g.title ?? ''">
            <NavGroup v-if="g.title" :title="g.title">
              <NavItem v-for="item in g.items" :key="item.href" :href="item.href" :icon="(item.icon as never)">{{ item.label }}</NavItem>
            </NavGroup>
            <template v-else>
              <NavItem v-for="item in g.items" :key="item.href" :href="item.href" :icon="(item.icon as never)">{{ item.label }}</NavItem>
            </template>
          </template>
        </template>
        <template #top>
          <form class="cs-admin__search" method="get" :action="route('admin.search')" role="search">
            <input class="cs-input" type="search" name="q" :value="q" placeholder="Search…" aria-label="Search" />
          </form>
          <ThemeToggle />
        </template>
        <Breadcrumbs v-if="crumbs?.length" :items="crumbs" class="cs-admin__crumbs" />
        <slot />
      </AppShell>
      <Toaster />
    </body>
  </html>
</template>

<style>
@layer cslug.components {
  body:has(.cs-shell) { margin: 0; }
  .cs-admin__crumbs { margin-bottom: 0.75rem; }
  .cs-admin__search .cs-input { width: min(16rem, 40vw); }
}
</style>
