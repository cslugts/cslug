<script setup lang="ts">
import { computed } from 'vue'
import { variants } from '../lib'
import Spinner from './spinner.vue'

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'link'
    size?: 'sm' | 'md' | 'lg' | 'icon'
    /** Renders a link (`<a>`) instead of a button. */
    href?: string
    type?: 'button' | 'submit' | 'reset'
    loading?: boolean
    disabled?: boolean
  }>(),
  { variant: 'primary', size: 'md', type: 'button' },
)

const classes = computed(() =>
  variants(
    'cs-button',
    {
      variant: {
        primary: 'cs-button--primary',
        secondary: 'cs-button--secondary',
        outline: 'cs-button--outline',
        ghost: 'cs-button--ghost',
        danger: 'cs-button--danger',
        link: 'cs-button--link',
      },
      size: { sm: 'cs-button--sm', md: 'cs-button--md', lg: 'cs-button--lg', icon: 'cs-button--icon' },
    },
    {},
  )({ variant: props.variant, size: props.size }),
)
const inert = computed(() => props.disabled || props.loading)
</script>

<template>
  <a
    v-if="href && !inert"
    :href="href"
    :class="classes"
  ><slot /></a>
  <button
    v-else
    :type="type"
    :class="classes"
    :disabled="inert"
    :aria-busy="loading || undefined"
  >
    <Spinner v-if="loading" size="1em" label="" />
    <slot />
  </button>
</template>

<style>
@layer cslug.components {
  .cs-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5em;
    font: inherit;
    font-family: var(--cs-font);
    font-weight: 500;
    line-height: 1.25;
    white-space: nowrap;
    text-decoration: none;
    cursor: pointer;
    border: 1px solid transparent;
    border-radius: calc(var(--cs-radius) - 2px);
    transition: background-color 0.15s, border-color 0.15s, color 0.15s, box-shadow 0.15s;
  }
  .cs-button:focus-visible {
    outline: none;
    box-shadow: 0 0 0 2px var(--cs-bg), 0 0 0 4px var(--cs-ring);
  }
  .cs-button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
  .cs-button--sm {
    height: calc(2rem * var(--cs-density));
    padding: 0 calc(0.75rem * var(--cs-density));
    font-size: 0.8125rem;
  }
  .cs-button--md {
    height: calc(2.25rem * var(--cs-density));
    padding: 0 calc(1rem * var(--cs-density));
    font-size: 0.875rem;
  }
  .cs-button--lg {
    height: calc(2.75rem * var(--cs-density));
    padding: 0 calc(1.5rem * var(--cs-density));
    font-size: 1rem;
  }
  .cs-button--icon {
    width: calc(2.25rem * var(--cs-density));
    height: calc(2.25rem * var(--cs-density));
    padding: 0;
  }
  .cs-button--primary {
    background: var(--cs-primary);
    color: var(--cs-primary-fg);
  }
  .cs-button--primary:hover:not(:disabled) {
    background: color-mix(in oklch, var(--cs-primary) 88%, var(--cs-bg));
  }
  .cs-button--secondary {
    background: var(--cs-muted);
    color: var(--cs-fg);
  }
  .cs-button--secondary:hover:not(:disabled) {
    background: color-mix(in oklch, var(--cs-muted) 85%, var(--cs-fg));
  }
  .cs-button--outline {
    background: var(--cs-bg);
    color: var(--cs-fg);
    border-color: var(--cs-input);
  }
  .cs-button--outline:hover:not(:disabled),
  .cs-button--ghost:hover:not(:disabled) {
    background: var(--cs-accent);
    color: var(--cs-accent-fg);
  }
  .cs-button--ghost {
    background: transparent;
    color: var(--cs-fg);
  }
  .cs-button--danger {
    background: var(--cs-danger);
    color: var(--cs-danger-fg);
  }
  .cs-button--danger:hover:not(:disabled) {
    background: color-mix(in oklch, var(--cs-danger) 88%, var(--cs-fg));
  }
  .cs-button--link {
    background: transparent;
    color: var(--cs-primary);
    height: auto;
    padding: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}
</style>
