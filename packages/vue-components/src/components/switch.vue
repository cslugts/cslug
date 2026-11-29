<script setup lang="ts">
import { computed } from 'vue'
import { useControl } from '../field'

/** On or off (a checkbox with `role="switch"`); posts `1` when on. */
const props = withDefaults(
  defineProps<{ modelValue?: boolean | null; name?: string; id?: string; label?: string }>(),
  // not false: an absent v-model must fall back to the form's value or the old input
  { modelValue: undefined },
)
const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()
const { value: model, onBlur, attrs } = useControl(props, (v) => emit('update:modelValue', v))
const checked = computed(
  () => model.value === true || model.value === 'on' || model.value === '1' || model.value === 'true',
)
</script>

<template>
  <label class="cs-check cs-switch">
    <input type="checkbox" role="switch" v-bind="attrs" value="1" :checked="checked"
      @change="model = ($event.target as HTMLInputElement).checked" @blur="onBlur" />
    <span v-if="$slots.default || label"><slot>{{ label }}</slot></span>
  </label>
</template>
