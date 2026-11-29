<script setup lang="ts">
import { Assets, useRequest, useT, route } from '@cslug/vue'
import { AppShell, Container, DropdownMenu, MenuItem, NavItem, ThemeScript, ThemeToggle, Toaster } from '@cslug/vue-components'

defineProps<{ title: string }>()
const { locale, user } = useRequest()
const { t } = useT()
</script>

<template>
  <html :lang="locale">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{{ title }} · {{ t('app.name') }}</title>
      <ThemeScript />
      <Assets entry="client" />
      <slot name="head" />
    </head>
    <body>
      <!-- signed in: the app shell; guests: the page alone (the auth pages use AuthLayout) -->
      <AppShell v-if="user" :title="title">
        <template #brand><a class="brand" :href="route('home')">{{ t('app.name') }}</a></template>
        <template #nav>
          <NavItem :href="route('todos.index')" icon="circle-check">{{ t('todos.title') }}</NavItem>
        </template>
        <template #top>
          <ThemeToggle />
          <DropdownMenu :label="user.name" align="end" variant="ghost">
            <MenuItem :action="route('logout')" icon="log-out">{{ t('auth.logout') }}</MenuItem>
          </DropdownMenu>
        </template>
        <slot />
      </AppShell>
      <Container v-else><slot /></Container>
      <Toaster />
    </body>
  </html>
</template>
