<script setup lang="ts">
import { computed } from 'vue'
import { csrfToken, formMethod } from '../lib'
import Button from './button.vue'
import Dialog from './dialog.vue'

/**
 * Ask before doing something: the confirm button posts a form to `action` (with the CSRF token, and `_method` for
 * PUT, PATCH, DELETE), so it works in a server view without any script of yours. Without `action`, it emits
 * `confirm` (in an island).
 */
const props = withDefaults(
  defineProps<{
    title: string
    description?: string
    action?: string
    method?: string
    confirm?: string
    cancel?: string
    variant?: 'primary' | 'danger'
    open?: boolean
  }>(),
  { confirm: 'Confirm', cancel: 'Cancel', variant: 'primary', method: 'post', open: undefined },
)
const emit = defineEmits<{ confirm: []; 'update:open': [boolean] }>()
const form = computed(() => formMethod(props.method))
const token = csrfToken()
</script>

<template>
  <Dialog :title="title" :description="description" size="sm" :open="open" @update:open="emit('update:open', $event)">
    <template v-if="$slots.trigger" #trigger><slot name="trigger" /></template>
    <slot />
    <template #footer>
      <form method="dialog"><Button variant="outline" type="submit">{{ cancel }}</Button></form>
      <form v-if="action" :method="form.method" :action="action">
        <input v-if="form.method === 'post'" type="hidden" name="_token" :value="token" />
        <input v-if="form.spoof" type="hidden" name="_method" :value="form.spoof" />
        <Button :variant="variant" type="submit">{{ confirm }}</Button>
      </form>
      <form v-else method="dialog" @submit="emit('confirm')">
        <Button :variant="variant" type="submit">{{ confirm }}</Button>
      </form>
    </template>
  </Dialog>
</template>
