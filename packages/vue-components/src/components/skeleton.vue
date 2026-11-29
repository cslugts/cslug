<template>
  <div class="cs-skeleton" aria-hidden="true" />
</template>

<style>
@layer cslug.components {
  .cs-skeleton {
    min-height: 1rem;
    background: var(--cs-muted);
    border-radius: calc(var(--cs-radius) - 2px);
    animation: cs-pulse 1.8s ease-in-out infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .cs-skeleton { animation: none; }
  }
}
</style>
