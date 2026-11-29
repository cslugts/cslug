<script setup lang="ts">
import { useControl } from '../field'

/** A text input of any `type` (email, password, number, date, datetime-local, file…), with `prefix`/`suffix` slots. */
const props = defineProps<{ modelValue?: string | number | null; name?: string; id?: string; type?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()
const { value, onBlur, attrs } = useControl(props, (v) => emit('update:modelValue', v))
const onInput = (event: Event) => {
  const el = event.target as HTMLInputElement
  value.value = props.type === 'number' ? (el.value === '' ? null : el.valueAsNumber) : el.value
}
</script>

<template>
  <span v-if="$slots.prefix || $slots.suffix" class="cs-input-wrap">
    <span v-if="$slots.prefix" class="cs-input-affix"><slot name="prefix" /></span>
    <input class="cs-input" :type="type ?? 'text'" v-bind="attrs" :value="type === 'file' ? undefined : value"
      @input="onInput" @blur="onBlur" />
    <span v-if="$slots.suffix" class="cs-input-affix"><slot name="suffix" /></span>
  </span>
  <input v-else class="cs-input" :type="type ?? 'text'" v-bind="attrs" :value="type === 'file' ? undefined : value"
    @input="onInput" @blur="onBlur" />
</template>
