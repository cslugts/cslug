<script setup lang="ts">
import { sharedData, useRequest } from '@cslug/vue'

const plan = sharedData<{ plan: string }>('account')?.plan
const keys = Object.keys(useRequest().shared).join(',')
</script>

<template>
  <p class="shared">{{ plan }} ({{ keys }})</p>
</template>
