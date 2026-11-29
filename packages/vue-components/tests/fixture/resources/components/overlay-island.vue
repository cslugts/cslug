<script setup lang="ts">
import { Button, Dialog, Tab, Tabs } from '@cslug/vue-components'
import { ref } from 'vue'

const open = ref(false)
const closed = ref(0)
const tab = ref(0)
</script>

<template>
  <div class="island" :data-open="open" :data-closed="closed" :data-tab="tab">
    <Button class="island-open" @click="open = true">Open</Button>
    <Dialog v-model:open="open" title="Island dialog" @close="closed++">
      <p class="island-dialog-body">Inside an island</p>
    </Dialog>
    <Tabs v-model="tab">
      <Tab title="A">a</Tab>
      <Tab title="B">b</Tab>
    </Tabs>
  </div>
</template>
