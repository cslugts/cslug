<script setup lang="ts">
import { computed } from 'vue'
import { csrfToken, formMethod, type IconName } from '../lib'
import Icon from './icon.vue'

/**
 * One entry of a `DropdownMenu`: a link (`href`), a form post (`action`, `method`: with the CSRF token and `_method`)
 * or a button (`@select`).
 */
const props = defineProps<{
  href?: string
  action?: string
  method?: string
  icon?: IconName
  disabled?: boolean
  variant?: 'default' | 'danger'
}>()
const emit = defineEmits<{ select: [] }>()
const form = computed(() => formMethod(props.method))
const token = props.action ? csrfToken() : ''
const classes = computed(() => ['cs-menu-item', props.variant === 'danger' && 'cs-menu-item--danger'])
</script>

<template>
  <a v-if="href && !disabled" :href="href" :class="classes" role="menuitem" tabindex="-1">
    <Icon v-if="icon" :name="icon" /><slot />
  </a>
  <form v-else-if="action && !disabled" :method="form.method" :action="action">
    <input v-if="form.method === 'post'" type="hidden" name="_token" :value="token" />
    <input v-if="form.spoof" type="hidden" name="_method" :value="form.spoof" />
    <button type="submit" :class="classes" role="menuitem" tabindex="-1"><Icon v-if="icon" :name="icon" /><slot /></button>
  </form>
  <button v-else type="button" :class="classes" role="menuitem" tabindex="-1"
    :aria-disabled="disabled || undefined" :disabled="disabled" @click="emit('select')">
    <Icon v-if="icon" :name="icon" /><slot />
  </button>
</template>

<style>
@layer cslug.components {
  .cs-menu-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: calc(0.4375rem * var(--cs-density)) 0.625rem;
    font: inherit;
    color: inherit;
    text-align: left;
    text-decoration: none;
    background: none;
    border: 0;
    border-radius: calc(var(--cs-radius) - 4px);
    cursor: pointer;
  }
  .cs-menu-item:hover, .cs-menu-item:focus-visible { background: var(--cs-accent); color: var(--cs-accent-fg); outline: none; }
  .cs-menu-item:disabled { opacity: 0.5; cursor: not-allowed; }
  .cs-menu-item--danger { color: var(--cs-danger); }
  .cs-menu-item .cs-icon { color: var(--cs-muted-fg); }
}
</style>
