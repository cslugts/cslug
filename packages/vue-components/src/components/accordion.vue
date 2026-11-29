<script setup lang="ts">
import { provide, useId } from 'vue'

/** Sections that open and close (native `<details>`: no script). Only one is open at a time unless `multiple`. */
const props = defineProps<{ multiple?: boolean }>()
provide('cs-accordion', props.multiple ? undefined : `cs-accordion-${useId()}`)
</script>

<template>
  <div class="cs-accordion"><slot /></div>
</template>

<style>
@layer cslug.components {
  .cs-accordion { font-family: var(--cs-font); border-top: 1px solid var(--cs-border); }
}
</style>
