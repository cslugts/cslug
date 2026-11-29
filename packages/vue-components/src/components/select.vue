<script setup lang="ts">
import { useControl } from '../field'

/** A native `<select>`: `options` as `[{ value, label }]` (or `<option>`s in the slot); `placeholder` is an empty first choice. */
const props = defineProps<{
  modelValue?: string | number | null
  name?: string
  id?: string
  options?: { value: string | number; label: string; disabled?: boolean }[]
  placeholder?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()
const { value, onBlur, attrs } = useControl(props, (v) => emit('update:modelValue', v))
const onChange = (event: Event) => {
  const raw = (event.target as HTMLSelectElement).value
  const match = props.options?.find((o) => String(o.value) === raw)
  value.value = match ? match.value : raw
}
</script>

<template>
  <select class="cs-select" v-bind="attrs" @change="onChange" @blur="onBlur">
    <option v-if="placeholder" value="" :selected="value === undefined || value === null || value === ''">{{ placeholder }}</option>
    <option v-for="o in options" :key="String(o.value)" :value="o.value" :disabled="o.disabled"
      :selected="String(o.value) === String(value)">{{ o.label }}</option>
    <slot />
  </select>
</template>
