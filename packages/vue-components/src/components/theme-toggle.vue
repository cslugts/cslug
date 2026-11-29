<script setup lang="ts">
import { useRuntime } from '@cslug/vue'
import { toggleTheme } from '../lib'
import Icon from './icon.vue'

withDefaults(defineProps<{ label?: string }>(), { label: 'Switch between light and dark' })
useRuntime('@cslug/vue-components')
</script>

<template>
  <button type="button" class="cs-theme-toggle" :aria-label="label" :title="label" data-cs-theme-toggle
    @click="toggleTheme()">
    <Icon name="sun" class="cs-theme-toggle__light" />
    <Icon name="moon" class="cs-theme-toggle__dark" />
  </button>
</template>

<style>
@layer cslug.components {
  .cs-theme-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: calc(2.25rem * var(--cs-density));
    height: calc(2.25rem * var(--cs-density));
    color: var(--cs-fg);
    background: transparent;
    border: 0;
    border-radius: calc(var(--cs-radius) - 2px);
    cursor: pointer;
  }
  .cs-theme-toggle:hover { background: var(--cs-accent); }
  .cs-theme-toggle:focus-visible { outline: 2px solid var(--cs-ring); }
  .cs-theme-toggle__dark { display: none; }
  :root[data-theme='dark'] .cs-theme-toggle__light { display: none; }
  :root[data-theme='dark'] .cs-theme-toggle__dark { display: inline; }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme='light']) .cs-theme-toggle__light { display: none; }
    :root:not([data-theme='light']) .cs-theme-toggle__dark { display: inline; }
  }
}
</style>
