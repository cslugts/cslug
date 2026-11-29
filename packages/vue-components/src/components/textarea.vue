<script setup lang="ts">
import { useControl } from '../field'

const props = defineProps<{ modelValue?: string | null; name?: string; id?: string; rows?: number }>()
const emit = defineEmits<{ 'update:modelValue': [value: unknown] }>()
const { value, onBlur, attrs } = useControl(props, (v) => emit('update:modelValue', v))
</script>

<template>
  <textarea class="cs-input" v-bind="attrs" :rows="rows ?? 4" :value="(value as string | null) ?? ''"
    @input="value = ($event.target as HTMLTextAreaElement).value" @blur="onBlur" />
</template>
