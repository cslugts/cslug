<script setup lang="ts">
import { useRuntime } from '@cslug/vue'
import { computed, ref } from 'vue'
import { type IconName, variants } from '../lib'
import Icon from './icon.vue'

const props = withDefaults(
  defineProps<{
    variant?: 'info' | 'success' | 'warning' | 'danger'
    title?: string
    /** A close button: removes the alert (in a server view through the component script; in an island, with Vue). */
    dismissible?: boolean
  }>(),
  { variant: 'info' },
)
const emit = defineEmits<{ dismiss: [] }>()
if (props.dismissible) useRuntime('@cslug/vue-components')

const shown = ref(true)
const icon: Record<string, IconName> = {
  info: 'info',
  success: 'circle-check',
  warning: 'triangle-alert',
  danger: 'circle-alert',
}
const classes = computed(() =>
  variants('cs-alert', {
    variant: {
      info: 'cs-alert--info',
      success: 'cs-alert--success',
      warning: 'cs-alert--warning',
      danger: 'cs-alert--danger',
    },
  })({ variant: props.variant }),
)
const dismiss = () => {
  shown.value = false
  emit('dismiss')
}
</script>

<template>
  <div
    v-if="shown"
    :class="classes"
    :role="variant === 'danger' || variant === 'warning' ? 'alert' : 'status'"
    :data-cs-dismissible="dismissible ? '' : undefined"
  >
    <Icon :name="icon[variant] ?? 'info'" size="1.125rem" class="cs-alert__icon" />
    <div class="cs-alert__content">
      <p v-if="title" class="cs-alert__title">{{ title }}</p>
      <div class="cs-alert__body"><slot /></div>
    </div>
    <button
      v-if="dismissible"
      type="button"
      class="cs-alert__close"
      aria-label="Dismiss"
      data-cs-dismiss
      @click="dismiss"
    >
      <Icon name="x" size="1rem" />
    </button>
  </div>
</template>

<style>
@layer cslug.components {
  .cs-alert {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: calc(0.875rem * var(--cs-density)) calc(1rem * var(--cs-density));
    font-family: var(--cs-font);
    font-size: 0.875rem;
    color: var(--cs-fg);
    background: var(--cs-surface);
    border: 1px solid var(--cs-border);
    border-left-width: 4px;
    border-radius: var(--cs-radius);
  }
  .cs-alert__icon { margin-top: 0.0625rem; }
  .cs-alert--info { border-left-color: var(--cs-info); }
  .cs-alert--info .cs-alert__icon { color: var(--cs-info); }
  .cs-alert--success { border-left-color: var(--cs-success); }
  .cs-alert--success .cs-alert__icon { color: var(--cs-success); }
  .cs-alert--warning { border-left-color: var(--cs-warning); }
  .cs-alert--warning .cs-alert__icon { color: var(--cs-warning); }
  .cs-alert--danger { border-left-color: var(--cs-danger); }
  .cs-alert--danger .cs-alert__icon { color: var(--cs-danger); }
  .cs-alert__content { flex: 1; min-width: 0; }
  .cs-alert__title { margin: 0 0 0.25rem; font-weight: 600; }
  .cs-alert__body > :first-child { margin-top: 0; }
  .cs-alert__body > :last-child { margin-bottom: 0; }
  .cs-alert__close {
    display: inline-flex;
    padding: 0.25rem;
    margin: -0.25rem -0.25rem 0 0;
    color: var(--cs-muted-fg);
    background: none;
    border: 0;
    border-radius: calc(var(--cs-radius) - 4px);
    cursor: pointer;
  }
  .cs-alert__close:hover { color: var(--cs-fg); background: var(--cs-accent); }
  .cs-alert__close:focus-visible { outline: 2px solid var(--cs-ring); }
}
</style>
