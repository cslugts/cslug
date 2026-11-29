<script setup lang="ts">
import { useForm, useT, route } from '@cslug/vue'
import { Button, Field, Form, Input, Select } from '@cslug/vue-components'
import type { v } from '@cslug/validation'
import type { StoreTodoValidator } from '#app/validators/store-todo-validator'
import { TodoPriority } from '#app/tables/todo-priority'   // not todo-table: that one imports the database

defineOptions({ lang: ['todos', 'validation'] })
const { t } = useT()

const form = useForm<v.input<typeof StoreTodoValidator>>({ title: '', priority: 'normal', dueOn: undefined })
const priorities = TodoPriority.map((p) => ({ value: p, label: t(`todos.priority.${p}`) }))
const reload = () => window.location.reload() // simplest refresh of the list
</script>

<template>
  <!-- action makes it work before hydration too (plain POST + redirect back) -->
  <Form :form="form" :action="route('todos.store')" class="new-todo" @success="reload">
    <Field name="title"><Input :placeholder="t('todos.new_placeholder')" required /></Field>
    <Field name="priority"><Select :options="priorities" /></Field>
    <Field name="dueOn"><Input type="date" /></Field>
    <Button type="submit">{{ t('todos.add') }}</Button>
  </Form>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
.new-todo { display: grid; grid-template-columns: 1fr auto auto auto; align-items: start; gap: $space-2; }
@media (max-width: 40rem) { .new-todo { grid-template-columns: 1fr; } }
</style>
