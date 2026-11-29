<script setup lang="ts">
import { Button, Combobox, Dialog, Tab, Tabs } from '@cslug/vue-components'
import { ref } from 'vue'

const open = ref(false)
const closed = ref(0)
const tab = ref(0)
const fruit = ref<string | number | null>(null)
const author = ref<string | number | null>('a1')
</script>

<template>
  <div class="island" :data-open="open" :data-closed="closed" :data-tab="tab">
    <Button class="island-open" @click="open = true">Open</Button>
    <Dialog v-model:open="open" title="Island dialog" @close="closed++">
      <p class="island-dialog-body">Inside an island</p>
    </Dialog>
    <Combobox v-model="fruit" name="fruit" class="cb-static" :options="[{ value: 'apple', label: 'Apple' }, { value: 'grape', label: 'Grape' }, { value: 'pear', label: 'Pear' }]" />
    <Combobox v-model="author" name="author" class="cb-search" search="/cb-search" selected-label="Ada Lovelace" clearable />
    <output class="cb-values">{{ fruit }}|{{ author }}</output>
    <Tabs v-model="tab">
      <Tab title="A">a</Tab>
      <Tab title="B">b</Tab>
    </Tabs>
  </div>
</template>
