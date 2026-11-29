<script setup lang="ts">
import { computed } from 'vue'
import { useControl } from '../field'

/** A checkbox with its own label (the slot or `label`); posts `value` (default `1`) when checked. */
const props = withDefaults(
  defineProps<{ modelValue?: boolean | null; name?: string; id?: string; label?: string; value?: string }>(),
  // not false: an absent v-model must fall back to the form's value or the old input
  { modelValue: undefined },
)
const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()
const { value: model, onBlur, attrs } = useControl(props, (v) => emit('update:modelValue', v))
const checked = computed(
  () =>
    model.value === true ||
    model.value === 'on' ||
    model.value === '1' ||
    model.value === 'true' ||
    model.value === props.value,
)
</script>

<template>
  <label class="cs-check">
    <input type="checkbox" v-bind="attrs" :value="value ?? '1'" :checked="checked"
      @change="model = ($event.target as HTMLInputElement).checked" @blur="onBlur" />
    <span><slot>{{ label }}</slot></span>
  </label>
</template>
