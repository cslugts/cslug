<script lang="ts">
import { NotFoundError } from '@cslug/core'
import { redirect } from '@cslug/http'
import type { PageContext } from '@cslug/vue'

export async function load({ params }: PageContext) {
  if (params.slug === 'missing') throw new NotFoundError('guide')
  if (params.slug === 'old') return redirect().to('/guides/new')
  return { title: `Guide ${params.slug}` }
}
</script>

<script setup lang="ts">
defineProps<{ slug: string; title: string }>()
</script>

<template>
  <article><h1>{{ title }}</h1><small>{{ slug }}</small></article>
</template>
