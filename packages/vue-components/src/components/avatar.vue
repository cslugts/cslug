<script setup lang="ts">
import { computed } from 'vue'
import { initials } from '../lib'

const props = withDefaults(
  defineProps<{ src?: string | null; name?: string | null; size?: 'sm' | 'md' | 'lg' | string }>(),
  { size: 'md' },
)
const SIZES: Record<string, string> = { sm: '1.75rem', md: '2.25rem', lg: '3rem' }
const dimension = computed(() => SIZES[props.size] ?? props.size)
</script>

<template>
  <span class="cs-avatar" :style="{ width: dimension, height: dimension }">
    <img v-if="src" :src="src" :alt="name ?? ''" class="cs-avatar__img" loading="lazy" />
    <span v-else class="cs-avatar__initials" :aria-label="name ?? undefined" role="img">{{ initials(name) }}</span>
  </span>
</template>

<style>
@layer cslug.components {
  .cs-avatar {
    display: inline-flex;
    flex-shrink: 0;
    overflow: hidden;
    border-radius: 999px;
    background: var(--cs-muted);
  }
  .cs-avatar__img { width: 100%; height: 100%; object-fit: cover; }
  .cs-avatar__initials {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    font-family: var(--cs-font);
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--cs-muted-fg);
  }
}
</style>
