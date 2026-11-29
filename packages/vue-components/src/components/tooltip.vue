<script setup lang="ts">
import { useId } from 'vue'

/** A short hint shown on hover and focus: CSS only, no script. Put a focusable element (a button) inside. */
withDefaults(defineProps<{ text: string; side?: 'top' | 'bottom' | 'left' | 'right' }>(), { side: 'top' })
const id = `cs-tooltip-${useId()}`
</script>

<template>
  <span class="cs-tooltip" :aria-describedby="id">
    <slot />
    <span :id="id" role="tooltip" :class="['cs-tooltip__text', `cs-tooltip__text--${side}`]">{{ text }}</span>
  </span>
</template>

<style>
@layer cslug.components {
  .cs-tooltip { position: relative; display: inline-flex; }
  .cs-tooltip__text {
    position: absolute;
    z-index: 50;
    width: max-content;
    max-width: 16rem;
    padding: 0.3125rem 0.5rem;
    font-family: var(--cs-font);
    font-size: 0.75rem;
    line-height: 1.3;
    color: var(--cs-bg);
    background: var(--cs-fg);
    border-radius: calc(var(--cs-radius) - 4px);
    pointer-events: none;
    opacity: 0;
    visibility: hidden;
    transition: opacity 0.12s 0.15s;
  }
  .cs-tooltip:hover > .cs-tooltip__text,
  .cs-tooltip:focus-within > .cs-tooltip__text { opacity: 1; visibility: visible; }
  .cs-tooltip__text--top { bottom: calc(100% + 6px); left: 50%; translate: -50% 0; }
  .cs-tooltip__text--bottom { top: calc(100% + 6px); left: 50%; translate: -50% 0; }
  .cs-tooltip__text--left { right: calc(100% + 6px); top: 50%; translate: 0 -50%; }
  .cs-tooltip__text--right { left: calc(100% + 6px); top: 50%; translate: 0 -50%; }
}
</style>
