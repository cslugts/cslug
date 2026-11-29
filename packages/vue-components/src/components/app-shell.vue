<script setup lang="ts">
import { useRequest, useRuntime } from '@cslug/vue'
import { h, provide, ref } from 'vue'
import Icon from './icon.vue'

/**
 * The frame of an app: a sidebar (brand, navigation, user), a top bar and the page, with an optional right panel.
 * The sidebar collapses to icons (remembered in the browser) and is a drawer on small screens.
 */
withDefaults(
  defineProps<{
    title?: string
    collapsible?: boolean
    sidebar?: 'left' | 'right' | 'none'
    /** Accessible name of the navigation. */
    label?: string
  }>(),
  { collapsible: true, sidebar: 'left', label: 'Main' },
)
useRuntime('@cslug/vue-components')
const collapsed = ref(false)
const mobileOpen = ref(false)
provide('cs-shell-collapsed', collapsed)
let nonce: string | undefined
try {
  nonce = useRequest().nonce || undefined
} catch {
  // in an island: no request
}
// before the sidebar paints: the collapsed state stored by the toggle (no flash on load)
const restore =
  "try{if(localStorage.getItem('cs-sidebar')==='collapsed')document.currentScript.parentElement.dataset.collapsed=''}catch(e){}"
/** The restore script, with the CSP nonce (a render function: `v-html` on a script renders nothing on the server). */
const RestoreScript = () => h('script', { nonce, innerHTML: restore })
const toggle = () => {
  collapsed.value = !collapsed.value
  try {
    localStorage.setItem('cs-sidebar', collapsed.value ? 'collapsed' : 'expanded')
  } catch {}
}
</script>

<template>
  <div :class="['cs-shell', `cs-shell--${sidebar}`]" :data-collapsed="collapsed ? '' : undefined"
    :data-mobile-open="mobileOpen ? '' : undefined" data-cs-shell>
    <RestoreScript v-if="collapsible && sidebar !== 'none'" />
    <aside v-if="sidebar !== 'none'" class="cs-shell__sidebar">
      <div class="cs-shell__brand"><slot name="brand" /></div>
      <nav class="cs-shell__nav" :aria-label="label"><slot name="nav" /></nav>
      <div v-if="$slots.user" class="cs-shell__user"><slot name="user" /></div>
      <button v-if="collapsible" type="button" class="cs-shell__collapse" aria-label="Collapse the sidebar"
        data-cs-sidebar-toggle @click="toggle">
        <Icon name="panel-left" />
      </button>
    </aside>
    <div class="cs-shell__backdrop" data-cs-sidebar-close @click="mobileOpen = false" />
    <div class="cs-shell__main">
      <header class="cs-shell__top">
        <button v-if="sidebar !== 'none'" type="button" class="cs-shell__menu" aria-label="Open the menu"
          data-cs-sidebar-open @click="mobileOpen = true">
          <Icon name="menu" />
        </button>
        <h1 v-if="title" class="cs-shell__title">{{ title }}</h1>
        <div class="cs-shell__top-slot"><slot name="top" /></div>
      </header>
      <div class="cs-shell__body">
        <main class="cs-shell__page"><slot /></main>
        <aside v-if="$slots.aside" class="cs-shell__aside"><slot name="aside" /></aside>
      </div>
    </div>
  </div>
</template>

<style>
@layer cslug.components {
  .cs-shell {
    --cs-sidebar-width: 16rem;
    display: flex;
    min-height: 100dvh;
    color: var(--cs-fg);
    background: var(--cs-bg);
    font-family: var(--cs-font);
  }
  .cs-shell--right { flex-direction: row-reverse; }
  .cs-shell[data-collapsed] { --cs-sidebar-width: 3.75rem; }
  .cs-shell__sidebar {
    position: sticky;
    top: 0;
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    width: var(--cs-sidebar-width);
    height: 100dvh;
    padding: 0.75rem;
    background: var(--cs-surface);
    border-right: 1px solid var(--cs-border);
    box-sizing: border-box;
    transition: width 0.15s;
  }
  .cs-shell--right .cs-shell__sidebar { border-right: 0; border-left: 1px solid var(--cs-border); }
  .cs-shell__brand { display: flex; align-items: center; gap: 0.5rem; min-height: 2.25rem; padding: 0 0.5rem 0.75rem; font-weight: 600; overflow: hidden; white-space: nowrap; }
  .cs-shell__nav { display: flex; flex-direction: column; gap: 0.125rem; flex: 1; overflow-y: auto; }
  .cs-shell__user { display: flex; align-items: center; gap: 0.5rem; padding-top: 0.75rem; border-top: 1px solid var(--cs-border); overflow: hidden; }
  .cs-shell__collapse, .cs-shell__menu {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.25rem;
    height: 2.25rem;
    color: var(--cs-muted-fg);
    background: none;
    border: 0;
    border-radius: calc(var(--cs-radius) - 2px);
    cursor: pointer;
  }
  .cs-shell__collapse { align-self: flex-end; margin-top: 0.5rem; }
  .cs-shell__collapse:hover, .cs-shell__menu:hover { color: var(--cs-fg); background: var(--cs-accent); }
  .cs-shell[data-collapsed] .cs-shell__collapse { align-self: center; rotate: 180deg; }
  .cs-shell[data-collapsed] .cs-nav__label, .cs-shell[data-collapsed] .cs-nav-group__title { display: none; }
  .cs-shell[data-collapsed] .cs-nav-item { justify-content: center; }
  .cs-shell__main { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  .cs-shell__top {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 3.5rem;
    padding: 0 calc(1.5rem * var(--cs-density));
    background: color-mix(in oklch, var(--cs-bg) 85%, transparent);
    backdrop-filter: blur(6px);
    border-bottom: 1px solid var(--cs-border);
  }
  .cs-shell__menu { display: none; }
  .cs-shell__title { margin: 0; font-size: 1rem; font-weight: 600; }
  .cs-shell__top-slot { display: flex; align-items: center; gap: 0.5rem; margin-left: auto; }
  .cs-shell__body { display: flex; flex: 1; }
  .cs-shell__page { flex: 1; min-width: 0; padding: calc(1.5rem * var(--cs-density)); }
  .cs-shell__aside { width: 20rem; padding: calc(1.5rem * var(--cs-density)); border-left: 1px solid var(--cs-border); }
  .cs-shell__backdrop { display: none; }
  @media (max-width: 48rem) {
    .cs-shell__sidebar {
      position: fixed;
      inset: 0 auto 0 0;
      z-index: 60;
      width: min(18rem, 85vw);
      translate: -100% 0;
      transition: translate 0.2s;
    }
    .cs-shell--right .cs-shell__sidebar { inset: 0 0 0 auto; translate: 100% 0; }
    .cs-shell[data-mobile-open] .cs-shell__sidebar { translate: 0 0; }
    .cs-shell[data-mobile-open] .cs-shell__backdrop { display: block; position: fixed; inset: 0; z-index: 50; background: oklch(0 0 0 / 0.45); }
    .cs-shell__collapse { display: none; }
    .cs-shell__menu { display: inline-flex; }
    .cs-shell[data-collapsed] .cs-nav__label, .cs-shell[data-collapsed] .cs-nav-group__title { display: revert; }
    .cs-shell__aside { display: none; }
  }
}
</style>
