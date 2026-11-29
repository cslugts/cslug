<script setup lang="ts">
import { computed, inject, provide, useId } from 'vue'
import { FIELD, FORM } from '../field'

/**
 * A label, a control (the default slot: Input, Select, Checkbox…), a hint and the field's error, linked for screen
 * readers. The control takes its name, id and value from here.
 */
const props = defineProps<{ name: string; label?: string; hint?: string; required?: boolean }>()
const form = inject(FORM, undefined)
const id = `cs-field-${useId()}`
const error = computed(() => (form?.form ? form.form.errors[props.name] : form?.errors[props.name]) ?? undefined)
const describedBy = computed(
  () => [props.hint && `${id}-hint`, error.value && `${id}-error`].filter(Boolean).join(' ') || undefined,
)
provide(FIELD, { id, name: props.name, describedBy, error, labelId: `${id}-label` })
</script>

<template>
  <div :class="['cs-field', error && 'cs-field--invalid']">
    <label v-if="label" :id="`${id}-label`" :for="id" class="cs-field__label">
      {{ label }}<span v-if="required" class="cs-field__required" aria-hidden="true"> *</span>
    </label>
    <slot />
    <p v-if="hint" :id="`${id}-hint`" class="cs-field__hint">{{ hint }}</p>
    <p v-if="error" :id="`${id}-error`" class="cs-field__error" aria-live="polite">{{ error }}</p>
  </div>
</template>

<style>
@layer cslug.components {
  .cs-field { display: flex; flex-direction: column; gap: 0.375rem; font-family: var(--cs-font); }
  .cs-field__label { font-size: 0.875rem; font-weight: 500; color: var(--cs-fg); }
  .cs-field__required { color: var(--cs-danger); }
  .cs-field__hint { margin: 0; font-size: 0.8125rem; color: var(--cs-muted-fg); }
  .cs-field__error { margin: 0; font-size: 0.8125rem; color: var(--cs-danger); }
  .cs-field-group { display: grid; gap: calc(1rem * var(--cs-density)); grid-template-columns: repeat(var(--cs-cols, 2), minmax(0, 1fr)); }
  @media (max-width: 40rem) { .cs-field-group { grid-template-columns: 1fr; } }
  /* controls */
  .cs-input, .cs-select {
    width: 100%;
    height: calc(2.25rem * var(--cs-density));
    padding: 0 0.75rem;
    font: inherit;
    font-size: 0.875rem;
    color: var(--cs-fg);
    background: var(--cs-bg);
    border: 1px solid var(--cs-input);
    border-radius: calc(var(--cs-radius) - 2px);
    box-sizing: border-box;
  }
  textarea.cs-input { height: auto; min-height: 5rem; padding: 0.5rem 0.75rem; resize: vertical; }
  .cs-input[type='file'] { height: auto; padding: 0.375rem 0.5rem; }
  .cs-input:focus-visible, .cs-select:focus-visible { outline: none; border-color: var(--cs-ring); box-shadow: 0 0 0 3px color-mix(in oklch, var(--cs-ring) 35%, transparent); }
  .cs-input:disabled, .cs-select:disabled { opacity: 0.55; cursor: not-allowed; }
  .cs-input[aria-invalid='true'], .cs-select[aria-invalid='true'] { border-color: var(--cs-danger); }
  .cs-input-wrap { display: flex; align-items: center; gap: 0.5rem; }
  .cs-input-wrap > .cs-input { flex: 1; }
  .cs-input-affix { font-size: 0.875rem; color: var(--cs-muted-fg); }
  .cs-check { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.875rem; cursor: pointer; }
  .cs-check input { width: 1rem; height: 1rem; margin: 0; accent-color: var(--cs-primary); }
  .cs-switch input {
    appearance: none;
    position: relative;
    width: 2.25rem;
    height: 1.25rem;
    background: var(--cs-input);
    border-radius: 999px;
    transition: background-color 0.15s;
  }
  .cs-switch input::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: calc(1.25rem - 4px);
    height: calc(1.25rem - 4px);
    background: var(--cs-bg);
    border-radius: 999px;
    transition: translate 0.15s;
  }
  .cs-switch input:checked { background: var(--cs-primary); }
  .cs-switch input:checked::after { translate: 1rem 0; }
  .cs-check input:focus-visible { outline: 2px solid var(--cs-ring); outline-offset: 2px; }
  .cs-radio-group { display: flex; flex-direction: column; gap: 0.5rem; }
  .cs-radio-group--inline { flex-direction: row; flex-wrap: wrap; gap: 1rem; }
}
</style>
