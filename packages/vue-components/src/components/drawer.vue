<script setup lang="ts">
import Dialog from './dialog.vue'

/** A panel sliding from a side of the screen: a `Dialog` with `side`. Same props, slots and `v-model:open`. */
withDefaults(
  defineProps<{
    side?: 'left' | 'right' | 'top' | 'bottom'
    title?: string
    description?: string
    open?: boolean
    dismissible?: boolean
    hideClose?: boolean
  }>(),
  { side: 'right', dismissible: true, open: undefined },
)
defineEmits<{ 'update:open': [boolean]; close: [] }>()
</script>

<template>
  <Dialog
    :side="side"
    :title="title"
    :description="description"
    :open="open"
    :dismissible="dismissible"
    :hide-close="hideClose"
    @update:open="$emit('update:open', $event)"
    @close="$emit('close')"
  >
    <template v-if="$slots.trigger" #trigger><slot name="trigger" /></template>
    <slot />
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
  </Dialog>
</template>
