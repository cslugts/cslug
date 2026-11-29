<script setup lang="ts">
import { Alert, Button, ThemeToggle } from '@cslug/vue-components'
</script>

<template>
  <main>
    <ThemeToggle />
    <Alert dismissible>Saved.</Alert>
    <Button variant="secondary" hydrate="load" />
  </main>
</template>
