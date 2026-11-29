<script setup lang="ts">
/** Fields side by side: `cols` columns (one on small screens). */
withDefaults(defineProps<{ cols?: number }>(), { cols: 2 })
</script>

<template>
  <div class="cs-field-group" :style="{ '--cs-cols': cols }"><slot /></div>
</template>
