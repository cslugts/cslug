<script setup lang="ts">
import { useT, route } from '@cslug/vue'
import { Button, EmptyState } from '@cslug/vue-components'
import Layout from '../layouts/default.vue'
const { t } = useT()
</script>

<template>
  <Layout :title="t('errors.not_found')">
    <EmptyState :title="t('errors.not_found')" icon="search">
      <Button :href="route('home')" variant="outline">{{ t('errors.back_home') }}</Button>
    </EmptyState>
  </Layout>
</template>
