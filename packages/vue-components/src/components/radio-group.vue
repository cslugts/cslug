<script setup lang="ts">
import { computed, inject, useId } from 'vue'
import { FIELD, useControl } from '../field'

/** One choice among `options`, as radio buttons; labelled by the `Field` around it. */
const props = defineProps<{
  modelValue?: string | number | null
  name?: string
  options: { value: string | number; label: string; disabled?: boolean }[]
  inline?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()
const field = inject(FIELD, undefined)
const { value, onBlur, attrs } = useControl({ ...props, id: undefined }, (v) => emit('update:modelValue', v))
const base = field?.id ?? `cs-radio-${useId()}`
const group = computed(() => ({
  role: 'radiogroup',
  'aria-labelledby': field?.labelId,
  'aria-invalid': attrs.value['aria-invalid'],
  'aria-describedby': attrs.value['aria-describedby'],
}))
</script>

<template>
  <div :id="base" :class="['cs-radio-group', inline && 'cs-radio-group--inline']" v-bind="group">
    <label v-for="(o, i) in options" :key="String(o.value)" class="cs-check">
      <input type="radio" :id="`${base}-${i}`" :name="attrs.name" :value="o.value" :disabled="o.disabled"
        :checked="String(o.value) === String(value)" @change="value = o.value" @blur="onBlur" />
      <span>{{ o.label }}</span>
    </label>
  </div>
</template>
