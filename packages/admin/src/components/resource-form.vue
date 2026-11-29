<script setup lang="ts">
import { useForm } from '@cslug/vue'
import { Button, Combobox, Field, Form, Input, MoneyInput, Select, Switch, Textarea } from '@cslug/vue-components'
import type { FieldSpec } from '../field'

/** The create or edit form of a resource, from its fields; validates live against the store/update handler. */
const props = defineProps<{
  fields: FieldSpec[]
  values: Record<string, unknown>
  /** Errors of a plain post that failed (shown until the fields are checked again). */
  errors?: Record<string, string>
  /** Labels of the current `belongsTo` values. */
  labels?: Record<string, string>
  action: string
  method: 'post' | 'put'
  cancel: string
}>()
const form = useForm({ ...props.values }, { action: props.action, method: props.method, validate: 'server' })
for (const [field, message] of Object.entries(props.errors ?? {})) form.setError(field, message)
const inputType: Record<string, string> = {
  email: 'email',
  url: 'url',
  number: 'number',
  date: 'date',
  datetime: 'datetime-local',
}
</script>

<template>
  <Form :form="form" :action="action" :method="method">
    <Field v-for="f in fields" :key="f.name" :name="f.name" :label="f.label" :hint="f.help" :required="f.required">
      <Textarea v-if="f.type === 'textarea' || f.type === 'json'" :placeholder="f.placeholder" :rows="f.type === 'json' ? 8 : 4" />
      <Switch v-else-if="f.type === 'boolean'" />
      <Select v-else-if="f.type === 'select'" :options="f.options" :placeholder="f.required ? 'Choose…' : '—'" />
      <Combobox v-else-if="f.type === 'belongsTo'" :search="f.related?.options" :selected-label="labels?.[f.name]"
        :placeholder="`Search ${f.related?.label.toLowerCase() ?? ''}…`" :clearable="!f.required" />
      <MoneyInput v-else-if="f.type === 'money'" :currency="f.currency ?? 'USD'" />
      <Input v-else :type="inputType[f.type] ?? 'text'" :placeholder="f.placeholder" />
    </Field>
    <div class="cs-admin-form__actions">
      <Button type="submit">Save</Button>
      <Button :href="cancel" variant="ghost">Cancel</Button>
    </div>
  </Form>
</template>

<style>
@layer cslug.components {
  .cs-admin-form__actions { display: flex; gap: 0.5rem; }
}
</style>
