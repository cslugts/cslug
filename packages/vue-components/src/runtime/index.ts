/**
 * The browser script of @cslug/vue-components: `<Assets>` adds it only to pages that rendered a component needing
 * it (`useRuntime('@cslug/vue-components')`). It gives server-rendered components their behaviour through event
 * delegation on `data-cs-*` attributes and ARIA roles, so it works with any markup and needs no setup. Inside an
 * island, Vue handles the same components, so everything under `<cslug-island>` is left alone.
 */
import { menuItems, menuKeydown, nextTab, selectTab, togglePopover } from '../dom'
import { toggleTheme } from '../theme'

/** The element matching `selector` from the event target, unless it belongs to an island. */
export function delegated(event: Event, selector: string): HTMLElement | null {
  const target = event.target instanceof Element ? event.target : null
  const el = target?.closest<HTMLElement>(selector) ?? null
  return el && !el.closest('cslug-island') ? el : null
}

type Handler<E extends Event> = (el: HTMLElement, event: E) => void

const byId = (id: string | undefined) => (id ? document.getElementById(id) : null)

const tabIndexOf = (tab: HTMLElement) =>
  Array.from(tab.closest('[role="tablist"]')?.querySelectorAll('[role="tab"]') ?? []).indexOf(tab)

/** Click behaviours, by selector (later features add theirs with `onClick`). */
const clicks: [string, Handler<MouseEvent>][] = [
  ['[data-cs-theme-toggle]', () => void toggleTheme()],
  ['[data-cs-dismiss]', (el) => el.closest('[data-cs-dismissible]')?.remove()],
  [
    '[data-cs-dialog-open]',
    (el) => {
      const dialog = byId(el.dataset.csDialogOpen) as HTMLDialogElement | null
      if (dialog && !dialog.open) dialog.showModal()
    },
  ],
  [
    'dialog[data-cs-dismissible-backdrop]',
    (el, event) => {
      if (event.target === el) (el as HTMLDialogElement).close()
    },
  ],
  [
    '[data-cs-popover]',
    (el) => {
      const panel = byId(el.dataset.csPopover)
      if (panel) togglePopover(el, panel)
    },
  ],
  [
    '[data-cs-menu]',
    (el) => {
      const menu = byId(el.dataset.csMenu)
      if (menu && togglePopover(el, menu)) menuItems(menu)[0]?.focus()
    },
  ],
  [
    '[role="menu"] [role="menuitem"]',
    (el) => {
      // a link navigates and a form posts; a plain button just closes the menu
      if (el.tagName === 'BUTTON' && (el as HTMLButtonElement).type === 'button')
        el.closest<HTMLElement>('[popover]')?.hidePopover()
    },
  ],
  [
    '[data-cs-select-all]',
    (el) => {
      const table = el.closest('[data-cs-table]')
      const on = (el as HTMLInputElement).checked
      for (const box of Array.from(table?.querySelectorAll<HTMLInputElement>('input[name="ids[]"]') ?? []))
        box.checked = on
    },
  ],
  [
    '[data-cs-sidebar-toggle]',
    (el) => {
      const shell = el.closest<HTMLElement>('[data-cs-shell]')
      if (!shell) return
      const collapsed = !('collapsed' in shell.dataset)
      if (collapsed) shell.dataset.collapsed = ''
      else delete shell.dataset.collapsed
      try {
        localStorage.setItem('cs-sidebar', collapsed ? 'collapsed' : 'expanded')
      } catch {}
    },
  ],
  [
    '[data-cs-sidebar-open]',
    (el) => {
      const shell = el.closest<HTMLElement>('[data-cs-shell]')
      if (shell) shell.dataset.mobileOpen = ''
    },
  ],
  [
    '[data-cs-sidebar-close], [data-cs-shell][data-mobile-open] .cs-nav-item',
    (el) => {
      const shell = el.closest<HTMLElement>('[data-cs-shell]')
      if (shell) delete shell.dataset.mobileOpen
    },
  ],
  [
    '[data-cs-tabs] [role="tab"]',
    (el) => {
      const list = el.closest('[role="tablist"]')
      if (list) selectTab(list, tabIndexOf(el), false)
    },
  ],
]

/** Keyboard behaviours. */
const keys: [string, Handler<KeyboardEvent>][] = [
  ['[role="menu"]', (el, event) => void menuKeydown(event, el)],
  [
    '[data-cs-tabs] [role="tablist"]',
    (el, event) => {
      const tabs = Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]'))
      const current = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true')
      const next = nextTab(event.key, current, tabs.length, el.getAttribute('aria-orientation') === 'vertical')
      if (next < 0) return
      event.preventDefault()
      selectTab(el, next)
    },
  ],
]

/** One more delegated click behaviour. */
export function onClick(selector: string, handler: Handler<MouseEvent>): void {
  clicks.push([selector, handler])
}

/** One more delegated keyboard behaviour. */
export function onKeydown(selector: string, handler: Handler<KeyboardEvent>): void {
  keys.push([selector, handler])
}

/** Tabs remembered in the URL hash (`#<name>=<index>`). */
function restoreTabs(): void {
  const [name, index] = decodeURIComponent(location.hash.slice(1)).split('=')
  if (!name || index === undefined) return
  const root = document.querySelector<HTMLElement>(`[data-cs-tabs="${CSS.escape(name)}"]`)
  const list = root?.querySelector('[role="tablist"]')
  if (list && !root?.closest('cslug-island')) selectTab(list, Number(index), false)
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
  document.addEventListener('keydown', (event) => {
    for (const [selector, handler] of keys) {
      const el = delegated(event, selector)
      if (el) handler(el, event)
    }
  })
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', restoreTabs)
  else restoreTabs()
}
