<script setup lang="ts">
/** One record's fields: label and value (a link with `href`), side by side (stacked on small screens); `#value-<key>` slots. */
defineProps<{ items: { key?: string; label: string; value?: unknown; href?: string }[] }>()
</script>

<template>
  <dl class="cs-dl">
    <div v-for="(item, i) in items" :key="item.key ?? i" class="cs-dl__row">
      <dt>{{ item.label }}</dt>
      <dd>
        <slot :name="`value-${item.key ?? i}`" :item="item">
          <a v-if="item.href" :href="item.href">{{ item.value ?? '—' }}</a><template v-else>{{ item.value ?? '—' }}</template>
        </slot>
      </dd>
    </div>
  </dl>
</template>

<style>
@layer cslug.components {
  .cs-dl { margin: 0; font-family: var(--cs-font); font-size: 0.875rem; }
  .cs-dl__row { display: grid; grid-template-columns: minmax(8rem, 1fr) 2fr; gap: 1rem; padding: calc(0.75rem * var(--cs-density)) 0; border-bottom: 1px solid var(--cs-border); }
  .cs-dl__row:last-child { border-bottom: 0; }
  .cs-dl dt { color: var(--cs-muted-fg); }
  .cs-dl dd { margin: 0; color: var(--cs-fg); }
  @media (max-width: 40rem) { .cs-dl__row { grid-template-columns: 1fr; gap: 0.25rem; } }
}
</style>
