<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useControl } from '../field'

/**
 * An amount typed as a decimal ("12.50") and posted in minor units (1250), the way cslug stores money (guide 26).
 * The visible input has no name; a hidden input carries the minor units.
 */
const props = defineProps<{
  modelValue?: number | bigint | string | null
  name?: string
  id?: string
  currency: string
  locale?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()
const { value, onBlur, attrs } = useControl(props, (v) => emit('update:modelValue', v))
const digits = computed(
  () =>
    new Intl.NumberFormat('en', { style: 'currency', currency: props.currency }).resolvedOptions()
      .maximumFractionDigits ?? 2,
)
const toText = (minor: unknown) => {
  if (minor === undefined || minor === null || minor === '') return ''
  const n = Number(minor)
  return Number.isFinite(n) ? (n / 10 ** digits.value).toFixed(digits.value) : ''
}
const text = ref(toText(value.value))
watch(value, (v) => {
  if (toMinor(text.value) !== (v === undefined || v === null || v === '' ? null : Number(v))) text.value = toText(v)
})
function toMinor(input: string): number | null {
  const cleaned = input.replace(/[^\d.,-]/g, '').replace(',', '.')
  if (!cleaned) return null
  const n = Number.parseFloat(cleaned)
  return Number.isFinite(n) ? Math.round(n * 10 ** digits.value) : null
}
const onInput = (event: Event) => {
  text.value = (event.target as HTMLInputElement).value
  value.value = toMinor(text.value)
}
const symbol = computed(
  () =>
    new Intl.NumberFormat(props.locale ?? 'en', { style: 'currency', currency: props.currency })
      .formatToParts(0)
      .find((p) => p.type === 'currency')?.value ?? props.currency,
)
</script>

<template>
  <span class="cs-input-wrap">
    <span class="cs-input-affix">{{ symbol }}</span>
    <input class="cs-input" type="text" inputmode="decimal" :id="attrs.id" :aria-invalid="attrs['aria-invalid']"
      :aria-describedby="attrs['aria-describedby']" :value="text" @input="onInput" @blur="onBlur" />
    <input v-if="attrs.name" type="hidden" :name="attrs.name" :value="value ?? ''" />
  </span>
</template>
