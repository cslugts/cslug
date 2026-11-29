<script setup lang="ts">
import type { IconName } from '../lib'
import Icon from './icon.vue'

/** What a list shows when it has nothing yet: an icon, a title, a sentence and an action. */
defineProps<{ title: string; description?: string; icon?: IconName }>()
</script>

<template>
  <div class="cs-empty">
    <span v-if="icon" class="cs-empty__icon"><Icon :name="icon" size="1.5rem" /></span>
    <p class="cs-empty__title">{{ title }}</p>
    <p v-if="description" class="cs-empty__description">{{ description }}</p>
    <div v-if="$slots.default" class="cs-empty__action"><slot /></div>
  </div>
</template>

<style>
@layer cslug.components {
  .cs-empty { display: flex; flex-direction: column; align-items: center; padding: 3rem 1.5rem; text-align: center; font-family: var(--cs-font); border: 1px dashed var(--cs-border); border-radius: var(--cs-radius); }
  .cs-empty__icon { display: inline-flex; padding: 0.75rem; margin-bottom: 0.75rem; color: var(--cs-muted-fg); background: var(--cs-muted); border-radius: 999px; }
  .cs-empty__title { margin: 0; font-weight: 600; }
  .cs-empty__description { max-width: 28rem; margin: 0.375rem 0 0; font-size: 0.875rem; color: var(--cs-muted-fg); }
  .cs-empty__action { margin-top: 1rem; }
}
</style>
