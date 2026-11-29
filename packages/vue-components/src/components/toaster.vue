<script setup lang="ts">
import { useRequest, useRuntime } from '@cslug/vue'
import type { IconName } from '../lib'
import Icon from './icon.vue'

/**
 * Where toasts appear (put it once in your layout). It shows the flash messages of the last redirect
 * (`redirect().with('success', 'Saved')`: keys `success`, `error`, `warning`, `info`) with no script of yours; they
 * fade after `duration`. Islands add more with `toast()`.
 */
const props = withDefaults(defineProps<{ duration?: number }>(), { duration: 5000 })
const KINDS = ['success', 'error', 'warning', 'info'] as const
const ICON: Record<(typeof KINDS)[number], IconName> = {
  success: 'check',
  error: 'circle-x',
  warning: 'triangle-alert',
  info: 'info',
}
let flash: Record<string, unknown> = {}
try {
  flash = useRequest().flash
} catch {
  // in an island: no request (toast() adds toasts there)
}
const toasts = KINDS.flatMap((kind) => {
  const value = flash[kind]
  const messages = Array.isArray(value) ? value : value ? [value] : []
  return messages.filter((m) => typeof m === 'string').map((message) => ({ kind, message: message as string }))
})
if (toasts.length) useRuntime('@cslug/vue-components')
const style = { '--cs-toast-duration': `${props.duration}ms` }
</script>

<template>
  <section class="cs-toaster" aria-live="polite" aria-label="Notifications">
    <div
      v-for="(t, i) in toasts"
      :key="i"
      :class="['cs-toast', `cs-toast--${t.kind}`]"
      :role="t.kind === 'error' ? 'alert' : 'status'"
      :style="style"
      data-cs-dismissible
    >
      <Icon :name="ICON[t.kind]" size="18" class="cs-toast__icon" />
      <div class="cs-toast__content"><p class="cs-toast__message">{{ t.message }}</p></div>
      <button type="button" class="cs-toast__close" aria-label="Dismiss" data-cs-dismiss>×</button>
    </div>
  </section>
</template>

<style>
@layer cslug.components {
  .cs-toaster {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 100;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    width: min(24rem, calc(100vw - 2rem));
    pointer-events: none;
  }
  .cs-toast {
    display: flex;
    align-items: flex-start;
    gap: 0.625rem;
    padding: 0.75rem 0.875rem;
    font-family: var(--cs-font);
    font-size: 0.875rem;
    color: var(--cs-fg);
    background: var(--cs-surface);
    border: 1px solid var(--cs-border);
    border-radius: var(--cs-radius);
    box-shadow: var(--cs-shadow-lg);
    pointer-events: auto;
    animation:
      cs-toast-in 0.2s ease-out,
      cs-toast-out 0.3s ease-in var(--cs-toast-duration, 5000ms) forwards;
  }
  .cs-toast:hover { animation-play-state: running, paused; }
  .cs-toast__icon { flex-shrink: 0; margin-top: 0.0625rem; }
  .cs-toast--success .cs-toast__icon { color: var(--cs-success); }
  .cs-toast--error .cs-toast__icon { color: var(--cs-danger); }
  .cs-toast--warning .cs-toast__icon { color: var(--cs-warning); }
  .cs-toast--info .cs-toast__icon { color: var(--cs-info); }
  .cs-toast__content { flex: 1; min-width: 0; }
  .cs-toast__title { margin: 0 0 0.125rem; font-weight: 600; }
  .cs-toast__message { margin: 0; }
  .cs-toast__close {
    padding: 0 0.25rem;
    font-size: 1.125rem;
    line-height: 1;
    color: var(--cs-muted-fg);
    background: none;
    border: 0;
    cursor: pointer;
  }
  .cs-toast__close:hover { color: var(--cs-fg); }
  @keyframes cs-toast-in { from { opacity: 0; transform: translateY(0.5rem); } }
  @keyframes cs-toast-out { to { opacity: 0; visibility: hidden; transform: translateY(0.25rem); } }
  @media (prefers-reduced-motion: reduce) {
    .cs-toast { animation: cs-toast-out 0.01s linear var(--cs-toast-duration, 5000ms) forwards; }
  }
}
</style>
