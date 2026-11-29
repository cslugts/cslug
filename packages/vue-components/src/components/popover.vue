<script setup lang="ts">
import { useRuntime } from '@cslug/vue'
import { ref, useId } from 'vue'
import { type Align, type Side, togglePopover } from '../dom'

/**
 * Content shown next to its trigger (the native `popover`: a click outside or Escape closes it). In a server view
 * the component script opens it; in an island, the click handler below.
 */
const props = withDefaults(defineProps<{ side?: Side; align?: Align; label?: string }>(), {
  side: 'bottom',
  align: 'start',
})
defineOptions({ inheritAttrs: false })
useRuntime('@cslug/vue-components')
const id = `cs-popover-${useId()}`
const panel = ref<HTMLElement>()
const trigger = ref<HTMLElement>()
const toggle = () => {
  if (panel.value && trigger.value) togglePopover(trigger.value, panel.value, props.side, props.align)
}
</script>

<template>
  <span ref="trigger" class="cs-popover-trigger" :data-cs-popover="id" aria-haspopup="dialog" :aria-controls="id"
    aria-expanded="false" @click="toggle"><slot name="trigger" /></span>
  <div v-bind="$attrs" :id="id" ref="panel" class="cs-popover" popover="auto" role="dialog" :aria-label="label"
    :data-side="side" :data-align="align">
    <slot />
  </div>
</template>

<style>
@layer cslug.components {
  .cs-popover-trigger { display: inline-flex; }
  .cs-popover {
    min-width: 12rem;
    max-width: min(24rem, calc(100vw - 1rem));
    padding: calc(0.75rem * var(--cs-density));
    color: var(--cs-fg);
    background: var(--cs-surface);
    border: 1px solid var(--cs-border);
    border-radius: var(--cs-radius);
    box-shadow: var(--cs-shadow-lg);
    font-family: var(--cs-font);
    font-size: 0.875rem;
  }
}
</style>
