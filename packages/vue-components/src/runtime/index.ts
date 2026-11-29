/**
 * The browser script of @cslug/vue-components: `<Assets>` adds it only to pages that rendered a component needing
 * it (`useRuntime('@cslug/vue-components')`). It gives server-rendered components their behaviour through event
 * delegation on `data-cs-*` attributes, so it works with any markup and needs no setup. Inside an island, Vue
 * handles the same components, so everything under `<cslug-island>` is left alone.
 */
import { toggleTheme } from '../theme'

/** The element matching `selector` from the event target, unless it belongs to an island. */
export function delegated(event: Event, selector: string): HTMLElement | null {
  const target = event.target instanceof Element ? event.target : null
  const el = target?.closest<HTMLElement>(selector) ?? null
  return el && !el.closest('cslug-island') ? el : null
}

/** Run each handler on clicks of its selector (handlers added by later features too). */
const clicks: [string, (el: HTMLElement, event: MouseEvent) => void][] = [
  ['[data-cs-theme-toggle]', () => void toggleTheme()],
  [
    '[data-cs-dismiss]',
    (el) => {
      el.closest('[data-cs-dismissible]')?.remove()
    },
  ],
]

export function onClick(selector: string, handler: (el: HTMLElement, event: MouseEvent) => void): void {
  clicks.push([selector, handler])
}

declare global {
  interface Window {
    __cslugUi?: boolean
  }
}

// once per page, even if the script is included twice
if (typeof document !== 'undefined' && !window.__cslugUi) {
  window.__cslugUi = true
  document.addEventListener('click', (event) => {
    for (const [selector, handler] of clicks) {
      const el = delegated(event, selector)
      if (el) handler(el, event)
    }
  })
}
