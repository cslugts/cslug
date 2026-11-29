<script setup lang="ts">
import { useRuntime } from '@cslug/vue'
import { ref, useId } from 'vue'
import { type Align, menuItems, menuKeydown, togglePopover } from '../dom'
import Button from './button.vue'
import Icon from './icon.vue'

/**
 * A menu of actions under a button: arrow keys, Home, End and typeahead move between items, Escape or a click
 * outside closes it. Items are `MenuItem`s (links, form posts or buttons) and `MenuSeparator`s.
 */
const props = withDefaults(
  defineProps<{
    /** The trigger button's text (or use the `trigger` slot). */
    label?: string
    align?: Align
    variant?: 'primary' | 'secondary' | 'outline' | 'ghost'
  }>(),
  { align: 'start', variant: 'outline' },
)
defineOptions({ inheritAttrs: false })
useRuntime('@cslug/vue-components')
const id = `cs-menu-${useId()}`
const menu = ref<HTMLElement>()
const trigger = ref<HTMLElement>()
const toggle = () => {
  if (!menu.value || !trigger.value) return
  if (togglePopover(trigger.value, menu.value, 'bottom', props.align)) menuItems(menu.value)[0]?.focus()
}
const keydown = (event: KeyboardEvent) => {
  if (menu.value) menuKeydown(event, menu.value)
}
</script>

<template>
  <span ref="trigger" class="cs-menu-trigger" :data-cs-menu="id" aria-haspopup="menu" :aria-controls="id"
    aria-expanded="false" @click="toggle">
    <slot name="trigger">
      <Button :variant="variant" type="button">{{ label }} <Icon name="chevron-down" /></Button>
    </slot>
  </span>
  <div v-bind="$attrs" :id="id" ref="menu" class="cs-menu" popover="auto" role="menu" :aria-label="label" :data-align="align"
    @keydown="keydown">
    <slot />
  </div>
</template>

<style>
@layer cslug.components {
  .cs-menu-trigger { display: inline-flex; }
  .cs-menu {
    min-width: 10rem;
    padding: 0.25rem;
    color: var(--cs-fg);
    background: var(--cs-surface);
    border: 1px solid var(--cs-border);
    border-radius: var(--cs-radius);
    box-shadow: var(--cs-shadow-lg);
    font-family: var(--cs-font);
    font-size: 0.875rem;
  }
  .cs-menu form { margin: 0; }
}
</style>
