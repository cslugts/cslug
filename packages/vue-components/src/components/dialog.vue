<script setup lang="ts">
import { useRuntime } from '@cslug/vue'
import { computed, onMounted, ref, useId, watch } from 'vue'
import Icon from './icon.vue'

/**
 * A modal dialog on the native `<dialog>`: focus stays inside, Escape closes it, focus returns to the trigger. In a
 * server view the component script opens it from the trigger; in an island, `v-model:open` controls it too.
 */
const props = withDefaults(
  defineProps<{
    title?: string
    description?: string
    /** Controlled (in an island): `v-model:open`. */
    open?: boolean
    size?: 'sm' | 'md' | 'lg' | 'xl' | 'full'
    /** `left`, `right`, `top` or `bottom`: a drawer sliding from that side (`<Drawer>` sets it). */
    side?: 'left' | 'right' | 'top' | 'bottom'
    /** Close when the backdrop is clicked (default true). */
    dismissible?: boolean
    /** Without the × button in the corner. */
    hideClose?: boolean
  }>(),
  { size: 'md', dismissible: true, open: undefined },
)
const emit = defineEmits<{ 'update:open': [boolean]; close: [] }>()
defineOptions({ inheritAttrs: false })
useRuntime('@cslug/vue-components')

const id = `cs-dialog-${useId()}`
const dialog = ref<HTMLDialogElement>()
const classes = computed(() => ['cs-dialog', `cs-dialog--${props.size}`, props.side && `cs-dialog--${props.side}`])

// what was last reported to the parent, so closing reports once whichever way it happened
let shown = false
const show = () => {
  if (dialog.value && !dialog.value.open) dialog.value.showModal()
  if (!shown) {
    shown = true
    emit('update:open', true)
  }
}
const onClose = () => {
  if (!shown) return
  shown = false
  emit('update:open', false)
  emit('close')
}
/** Close it (the native `close` event is not fired by every browser for `dialog.close()`: report it here too). */
const close = () => {
  dialog.value?.close()
  onClose()
}
/** After a `method="dialog"` form (the ×, a Cancel button) or Escape closed it: report it without waiting for `close`. */
const afterNativeClose = () =>
  setTimeout(() => {
    if (dialog.value && !dialog.value.open) onClose()
  })
const onSubmit = (event: SubmitEvent) => {
  if ((event.target as HTMLFormElement | null)?.method === 'dialog') afterNativeClose()
}
const onBackdrop = (event: MouseEvent) => {
  if (props.dismissible && event.target === dialog.value) close()
}
watch(
  () => props.open,
  (open) => {
    if (open === true) show()
    else if (open === false && dialog.value?.open) close()
  },
)
onMounted(() => {
  if (props.open) show()
})
defineExpose({ show, close })
</script>

<template>
  <span v-if="$slots.trigger" class="cs-dialog-trigger" :data-cs-dialog-open="id" @click="show">
    <slot name="trigger" />
  </span>
  <dialog
    v-bind="$attrs"
    :id="id"
    ref="dialog"
    :class="classes"
    :aria-labelledby="title ? `${id}-title` : undefined"
    :aria-describedby="description ? `${id}-description` : undefined"
    :data-cs-dismissible-backdrop="dismissible ? '' : undefined"
    @close="onClose"
    @cancel="afterNativeClose"
    @submit="onSubmit"
    @click="onBackdrop"
  >
    <div class="cs-dialog__panel">
      <header v-if="title || description || !hideClose" class="cs-dialog__header">
        <div>
          <h2 v-if="title" :id="`${id}-title`" class="cs-dialog__title">{{ title }}</h2>
          <p v-if="description" :id="`${id}-description`" class="cs-dialog__description">{{ description }}</p>
        </div>
        <form v-if="!hideClose" method="dialog">
          <button class="cs-dialog__close" aria-label="Close"><Icon name="x" size="1.125rem" /></button>
        </form>
      </header>
      <div class="cs-dialog__body"><slot /></div>
      <footer v-if="$slots.footer" class="cs-dialog__footer"><slot name="footer" /></footer>
    </div>
  </dialog>
</template>

<style>
@layer cslug.components {
  .cs-dialog-trigger { display: contents; }
  .cs-dialog {
    max-width: min(32rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 2rem);
    width: 100%;
    padding: 0;
    color: var(--cs-fg);
    background: var(--cs-surface);
    border: 1px solid var(--cs-border);
    border-radius: var(--cs-radius);
    box-shadow: var(--cs-shadow-lg);
    font-family: var(--cs-font);
  }
  .cs-dialog::backdrop { background: oklch(0 0 0 / 0.45); }
  .cs-dialog[open] { animation: cs-dialog-in 0.15s ease-out; }
  .cs-dialog--sm { max-width: min(24rem, calc(100vw - 2rem)); }
  .cs-dialog--lg { max-width: min(48rem, calc(100vw - 2rem)); }
  .cs-dialog--xl { max-width: min(64rem, calc(100vw - 2rem)); }
  .cs-dialog--full { max-width: calc(100vw - 2rem); height: calc(100dvh - 2rem); }
  .cs-dialog__panel { display: flex; flex-direction: column; max-height: inherit; }
  .cs-dialog__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: calc(1.25rem * var(--cs-density)) calc(1.5rem * var(--cs-density)) 0;
  }
  .cs-dialog__title { margin: 0; font-size: 1.0625rem; font-weight: 600; }
  .cs-dialog__description { margin: 0.375rem 0 0; font-size: 0.875rem; color: var(--cs-muted-fg); }
  .cs-dialog__close {
    display: inline-flex;
    padding: 0.25rem;
    color: var(--cs-muted-fg);
    background: none;
    border: 0;
    border-radius: calc(var(--cs-radius) - 4px);
    cursor: pointer;
  }
  .cs-dialog__close:hover { color: var(--cs-fg); background: var(--cs-accent); }
  .cs-dialog__close:focus-visible { outline: 2px solid var(--cs-ring); }
  .cs-dialog__body {
    padding: calc(1rem * var(--cs-density)) calc(1.5rem * var(--cs-density));
    overflow: auto;
    font-size: 0.875rem;
  }
  .cs-dialog__footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    padding: 0 calc(1.5rem * var(--cs-density)) calc(1.25rem * var(--cs-density));
  }
  /* drawers */
  .cs-dialog--left, .cs-dialog--right, .cs-dialog--top, .cs-dialog--bottom { margin: 0; border-radius: 0; max-height: none; }
  .cs-dialog--left, .cs-dialog--right { height: 100dvh; max-width: min(24rem, 90vw); }
  .cs-dialog--left { inset: 0 auto 0 0; border-width: 0 1px 0 0; }
  .cs-dialog--right { inset: 0 0 0 auto; border-width: 0 0 0 1px; }
  .cs-dialog--top, .cs-dialog--bottom { width: 100vw; max-width: 100vw; max-height: 85dvh; }
  .cs-dialog--top { inset: 0 0 auto 0; border-width: 0 0 1px; }
  .cs-dialog--bottom { inset: auto 0 0 0; border-width: 1px 0 0; }
  .cs-dialog--left[open] { animation: cs-drawer-left 0.2s ease-out; }
  .cs-dialog--right[open] { animation: cs-drawer-right 0.2s ease-out; }
  .cs-dialog--top[open] { animation: cs-drawer-top 0.2s ease-out; }
  .cs-dialog--bottom[open] { animation: cs-drawer-bottom 0.2s ease-out; }
  @keyframes cs-dialog-in { from { opacity: 0; transform: translateY(4px) scale(0.98); } }
  @keyframes cs-drawer-left { from { transform: translateX(-100%); } }
  @keyframes cs-drawer-right { from { transform: translateX(100%); } }
  @keyframes cs-drawer-top { from { transform: translateY(-100%); } }
  @keyframes cs-drawer-bottom { from { transform: translateY(100%); } }
  @media (prefers-reduced-motion: reduce) {
    .cs-dialog[open] { animation: none; }
  }
}
</style>
