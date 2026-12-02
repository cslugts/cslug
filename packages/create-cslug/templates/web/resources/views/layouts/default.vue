<script setup lang="ts">
import { Assets, route, useRequest, useT } from '@cslug/vue'

defineProps<{ title: string }>()
const { locale, flash } = useRequest()
const { t } = useT()
</script>

<template>
  <html :lang="locale">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{{ title }} · {{ t('app.name') }}</title>
      <Assets entry="client" />
      <slot name="head" />
    </head>
    <body>
      <header class="site-header">
        <a class="brand" :href="route('home')">{{ t('app.name') }}</a>
      </header>

      <p v-for="(message, type) in flash" :key="type" class="flash" :data-type="type">{{ message }}</p>

      <main class="container"><slot /></main>
    </body>
  </html>
</template>
