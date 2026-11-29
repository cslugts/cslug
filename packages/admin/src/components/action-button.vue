<script setup lang="ts">
import { Button, csrfToken, Dialog } from '@cslug/vue-components'
import { useId } from 'vue'
import type { ActionSpec } from '../actions'

/**
 * One action: a button that posts `ids[]` to the action route; with a confirmation or fields, a dialog first.
 * In the list it submits the table's bulk form (`form`, the checked rows); on a record's page, its own form (`id`).
 */
const props = defineProps<{ action: ActionSpec; url: string; form?: string; id?: string }>()
const own = `cs-action-${useId()}`
const target = props.form ?? own
const token = csrfToken()
const plain = !props.action.confirm && !props.action.fields.length
const control = (type: string) =>
  ({ email: 'email', url: 'url', number: 'number', money: 'number', date: 'date', datetime: 'datetime-local' })[type] ??
  'text'
</script>

<template>
  <span class="cs-admin-action">
    <!-- the record's own form (on its page); in the list the table's bulk form is used -->
    <form v-if="!form" :id="own" method="post" :action="url" hidden>
      <input type="hidden" name="ids[]" :value="id" />
    </form>
    <input type="hidden" name="_token" :value="token" :form="target" />
    <Button v-if="plain" type="submit" :form="target" :formaction="url" :variant="action.variant === 'danger' ? 'danger' : 'outline'"
      size="sm">{{ action.label }}</Button>
    <Dialog v-else :title="action.label" :description="action.confirm" size="sm">
      <template #trigger>
        <Button type="button" :variant="action.variant === 'danger' ? 'danger' : 'outline'" size="sm">{{ action.label }}</Button>
      </template>
      <div class="cs-form">
        <label v-for="f in action.fields" :key="f.name" class="cs-field">
          <span class="cs-field__label">{{ f.label }}</span>
          <textarea v-if="f.type === 'textarea' || f.type === 'json'" class="cs-input" :name="f.name" :form="target"
            :required="f.required" />
          <select v-else-if="f.type === 'select'" class="cs-select" :name="f.name" :form="target" :required="f.required">
            <option v-for="o in f.options" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
          <input v-else-if="f.type === 'boolean'" type="checkbox" :name="f.name" value="1" :form="target" />
          <input v-else class="cs-input" :type="control(f.type)" :name="f.name" :form="target" :required="f.required" />
        </label>
      </div>
      <template #footer>
        <Button type="submit" :form="target" :formaction="url" :variant="action.variant">{{ action.label }}</Button>
      </template>
    </Dialog>
  </span>
</template>

<style>
@layer cslug.components {
  .cs-admin-action { display: inline-flex; }
}
</style>
