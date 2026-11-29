<script setup lang="ts">
import { useT, route, serialize } from '@cslug/vue'
import { Badge, Button, Card, Cluster, EmptyState, PageHeader } from '@cslug/vue-components'
import Layout from '../layouts/default.vue'
import NewTodoForm from '#components/new-todo-form.vue'
import TodoItem from '#components/todo-item.vue'
import type { Todo } from '#app/tables/todo-table'
import type { TodoFilter } from '#app/repositories/todo-repository'

defineProps<{
  todos: Todo[]
  stats: { open: number; done: number; overdue: number }
  filter: TodoFilter
}>()
const { t } = useT()
const filters: TodoFilter[] = ['all', 'open', 'done']
</script>

<template>
  <Layout :title="t('todos.title')">
    <PageHeader :title="t('todos.title')" :description="t('todos.stats', { open: stats.open, done: stats.done })">
      <template #actions>
        <Badge v-if="stats.overdue" variant="danger">{{ t('todos.overdue', { count: stats.overdue }) }}</Badge>
      </template>
    </PageHeader>

    <Card>
      <!-- Island: submits with fetch and reloads the list. Server-rendered as a normal form first. -->
      <NewTodoForm hydrate="visible" />
    </Card>

    <Cluster as="nav" class="filters">
      <Button v-for="f in filters" :key="f" :href="route('todos.index', {}, { query: { filter: f } })"
        :variant="f === filter ? 'secondary' : 'ghost'" size="sm" :aria-current="f === filter ? 'page' : undefined">
        {{ t(`todos.filter.${f}`) }}
      </Button>
    </Cluster>

    <ul v-if="todos.length" class="todo-list">
      <!-- Island per item: checkbox toggles with fetch. Props are serialized (Date → string). -->
      <TodoItem v-for="todo in todos" :key="todo.id" :todo="serialize(todo)" hydrate="idle" />
    </ul>
    <EmptyState v-else :title="t('todos.empty')" icon="circle-check" />
  </Layout>
</template>
