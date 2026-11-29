<script setup lang="ts">
import { computed } from 'vue'
import { variants } from '../lib'

const props = withDefaults(
  defineProps<{ variant?: 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'danger' | 'info' }>(),
  { variant: 'default' },
)
const classes = computed(() =>
  variants('cs-badge', {
    variant: {
      default: 'cs-badge--default',
      secondary: 'cs-badge--secondary',
      outline: 'cs-badge--outline',
      success: 'cs-badge--success',
      warning: 'cs-badge--warning',
      danger: 'cs-badge--danger',
      info: 'cs-badge--info',
    },
  })({ variant: props.variant }),
)
</script>

<template>
  <span :class="classes"><slot /></span>
</template>

<style>
@layer cslug.components {
  .cs-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25em;
    padding: 0.125rem 0.5rem;
    font-family: var(--cs-font);
    font-size: 0.75rem;
    font-weight: 500;
    line-height: 1.25rem;
    white-space: nowrap;
    border: 1px solid transparent;
    border-radius: 999px;
  }
  .cs-badge--default { background: var(--cs-primary); color: var(--cs-primary-fg); }
  .cs-badge--secondary { background: var(--cs-muted); color: var(--cs-fg); }
  .cs-badge--outline { border-color: var(--cs-border); color: var(--cs-fg); }
  .cs-badge--success { background: color-mix(in oklch, var(--cs-success) 15%, transparent); color: var(--cs-success); }
  .cs-badge--warning { background: color-mix(in oklch, var(--cs-warning) 20%, transparent); color: color-mix(in oklch, var(--cs-warning) 70%, var(--cs-fg)); }
  .cs-badge--danger { background: color-mix(in oklch, var(--cs-danger) 15%, transparent); color: var(--cs-danger); }
  .cs-badge--info { background: color-mix(in oklch, var(--cs-info) 15%, transparent); color: var(--cs-info); }
}
</style>
