/**
 * Browser behaviour shared by the component script (server views) and the components' own handlers (islands), so
 * a dialog, a menu or tabs behave the same in both. Only called in the browser.
 */

export type Side = 'top' | 'bottom' | 'left' | 'right'
export type Align = 'start' | 'center' | 'end'

/**
 * Put a floating element (a popover in the top layer, `position: fixed`) next to its anchor: on `side` when it fits,
 * else on the opposite side; kept inside the viewport.
 */
export function place(anchor: Element, floating: HTMLElement, side: Side = 'bottom', align: Align = 'start', gap = 6) {
  const a = anchor.getBoundingClientRect()
  const f = floating.getBoundingClientRect()
  const vw = document.documentElement.clientWidth
  const vh = document.documentElement.clientHeight
  const vertical = side === 'top' || side === 'bottom'
  let s = side
  if (s === 'bottom' && a.bottom + gap + f.height > vh && a.top - gap - f.height >= 0) s = 'top'
  else if (s === 'top' && a.top - gap - f.height < 0) s = 'bottom'
  else if (s === 'right' && a.right + gap + f.width > vw && a.left - gap - f.width >= 0) s = 'left'
  else if (s === 'left' && a.left - gap - f.width < 0) s = 'right'
  let top: number
  let left: number
  if (vertical) {
    top = s === 'bottom' ? a.bottom + gap : a.top - gap - f.height
    left = align === 'start' ? a.left : align === 'end' ? a.right - f.width : a.left + (a.width - f.width) / 2
  } else {
    left = s === 'right' ? a.right + gap : a.left - gap - f.width
    top = align === 'start' ? a.top : align === 'end' ? a.bottom - f.height : a.top + (a.height - f.height) / 2
  }
  floating.style.position = 'fixed'
  floating.style.margin = '0'
  floating.style.inset = 'auto'
  floating.style.top = `${Math.round(Math.max(4, Math.min(top, vh - f.height - 4)))}px`
  floating.style.left = `${Math.round(Math.max(4, Math.min(left, vw - f.width - 4)))}px`
  floating.dataset.side = s
}

/** Open a popover next to its trigger (or close it if open). */
export function togglePopover(trigger: Element, popover: HTMLElement, side?: Side, align?: Align): boolean {
  const open = popover.matches(':popover-open')
  if (open) {
    popover.hidePopover()
    return false
  }
  popover.showPopover()
  place(
    trigger,
    popover,
    side ?? ((popover.dataset.side as Side) || 'bottom'),
    align ?? ((popover.dataset.align as Align) || 'start'),
  )
  trigger.setAttribute('aria-expanded', 'true')
  popover.addEventListener('toggle', () => trigger.setAttribute('aria-expanded', 'false'), { once: true })
  return true
}

/** The enabled items of a menu. */
export const menuItems = (menu: Element): HTMLElement[] =>
  Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).filter((i) => !i.hasAttribute('aria-disabled'))

/** Arrow keys, Home and End, and typeahead in a `role="menu"`. Returns true when it handled the key. */
export function menuKeydown(event: KeyboardEvent, menu: HTMLElement): boolean {
  const items = menuItems(menu)
  if (!items.length) return false
  const current = items.indexOf(document.activeElement as HTMLElement)
  let next = -1
  if (event.key === 'ArrowDown') next = (current + 1) % items.length
  else if (event.key === 'ArrowUp') next = current <= 0 ? items.length - 1 : current - 1
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = items.length - 1
  else if (event.key.length === 1 && /\S/.test(event.key)) {
    const key = event.key.toLowerCase()
    const order = [...items.slice(current + 1), ...items.slice(0, current + 1)]
    const hit = order.find((i) => i.textContent?.trim().toLowerCase().startsWith(key))
    if (hit) next = items.indexOf(hit)
  }
  if (next < 0) return false
  event.preventDefault()
  items[next]?.focus()
  return true
}

/** The tab index a key moves to (arrows wrap, Home, End), or -1. */
export function nextTab(key: string, current: number, count: number, vertical = false): number {
  const forward = vertical ? 'ArrowDown' : 'ArrowRight'
  const back = vertical ? 'ArrowUp' : 'ArrowLeft'
  if (key === forward) return (current + 1) % count
  if (key === back) return (current - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return -1
}

/** Select tab `index` of a server-rendered tab list: tabs, roving tabindex, panels. */
export function selectTab(tablist: Element, index: number, focus = true): void {
  const tabs = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]'))
  tabs.forEach((tab, i) => {
    const on = i === index
    tab.setAttribute('aria-selected', String(on))
    tab.tabIndex = on ? 0 : -1
    const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '')
    if (panel) panel.hidden = !on
    if (on && focus) tab.focus()
  })
  const root = tablist.closest<HTMLElement>('[data-cs-tabs]')
  const key = root?.dataset.csTabs
  if (key && tabs[index]) history.replaceState(null, '', `#${key}=${index}`)
}

/** The CSRF token of the page (`<meta name="csrf-token">`, written by `<Assets>`). */
export function pageCsrfToken(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? ''
}
