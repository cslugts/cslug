<script setup lang="ts">
import { computed } from 'vue'
import { type FormLike, provideForm } from '../field'
import { csrfToken, formMethod } from '../lib'
import Alert from './alert.vue'

/**
 * A form. With a `useForm()` form (in an island) it submits without reloading the page, shows the fields' errors
 * and checks them live; without one it is a plain HTML form that works with no script, the fields showing the old
 * input and errors after a failed post. Both carry the CSRF token and `_method`, so an island's form posts like a
 * plain one before it hydrates.
 */
const props = withDefaults(defineProps<{ form?: FormLike; action?: string; method?: string }>(), { method: 'post' })
const emit = defineEmits<{ success: [response: unknown]; error: [errors: Record<string, string | undefined>] }>()
provideForm(props.form)
const m = computed(() => formMethod(props.method))
// also in an island's form: before it hydrates, it posts like a plain form (useForm sends the token in a header)
const token = csrfToken()

type Submittable = FormLike & {
  submit: ((method: string, url: string) => Promise<boolean>) & (() => Promise<boolean>)
  response?: unknown
}
/** To `action` with `method` when given, else to the form's own `action` option (`useForm(data, { action })`). */
const submit = async () => {
  const form = props.form as Submittable
  const ok = props.action ? await form.submit(props.method.toLowerCase(), props.action) : await form.submit()
  if (ok) emit('success', form.response)
  else emit('error', form.errors)
}
</script>

<template>
  <form v-if="form" class="cs-form" :action="action" :method="m.method" novalidate @submit.prevent="submit">
    <input v-if="m.method === 'post'" type="hidden" name="_token" :value="token" />
    <input v-if="m.spoof" type="hidden" name="_method" :value="m.spoof" />
    <Alert v-if="form.error" variant="danger">{{ form.error }}</Alert>
    <slot />
  </form>
  <form v-else class="cs-form" :action="action" :method="m.method">
    <input v-if="m.method === 'post'" type="hidden" name="_token" :value="token" />
    <input v-if="m.spoof" type="hidden" name="_method" :value="m.spoof" />
    <slot />
  </form>
</template>

<style>
@layer cslug.components {
  .cs-form { display: flex; flex-direction: column; gap: calc(1rem * var(--cs-density)); font-family: var(--cs-font); }
}
</style>
