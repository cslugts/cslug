<script setup lang="ts">
/** A centred card for sign-in pages: the brand above, a title and description, the form, links below. */
defineProps<{ title: string; description?: string }>()
</script>

<template>
  <div class="cs-auth">
    <div class="cs-auth__inner">
      <div v-if="$slots.brand" class="cs-auth__brand"><slot name="brand" /></div>
      <div class="cs-auth__card">
        <h1 class="cs-auth__title">{{ title }}</h1>
        <p v-if="description" class="cs-auth__description">{{ description }}</p>
        <slot />
      </div>
      <div v-if="$slots.footer" class="cs-auth__footer"><slot name="footer" /></div>
    </div>
  </div>
</template>

<style>
@layer cslug.components {
  .cs-auth { display: grid; place-items: center; min-height: 100dvh; padding: 1.5rem; color: var(--cs-fg); background: var(--cs-muted); font-family: var(--cs-font); box-sizing: border-box; }
  .cs-auth__inner { width: min(26rem, 100%); }
  .cs-auth__brand { display: flex; justify-content: center; margin-bottom: 1.5rem; font-size: 1.125rem; font-weight: 600; }
  .cs-auth__card { padding: 2rem; background: var(--cs-surface); border: 1px solid var(--cs-border); border-radius: var(--cs-radius); box-shadow: var(--cs-shadow); }
  .cs-auth__title { margin: 0; font-size: 1.25rem; font-weight: 600; }
  .cs-auth__description { margin: 0.375rem 0 1.5rem; font-size: 0.875rem; color: var(--cs-muted-fg); }
  .cs-auth__footer { margin-top: 1rem; font-size: 0.875rem; text-align: center; color: var(--cs-muted-fg); }
}
</style>
