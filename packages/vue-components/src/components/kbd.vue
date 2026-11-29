<template>
  <kbd class="cs-kbd"><slot /></kbd>
</template>

<style>
@layer cslug.components {
  .cs-kbd {
    display: inline-flex;
    align-items: center;
    min-width: 1.5em;
    height: 1.5em;
    padding: 0 0.375em;
    font-family: var(--cs-font-mono);
    font-size: 0.75rem;
    color: var(--cs-muted-fg);
    background: var(--cs-muted);
    border: 1px solid var(--cs-border);
    border-bottom-width: 2px;
    border-radius: 0.3em;
  }
}
</style>
