// drives the overlays page in headless Chrome and writes what happened into #results
import { mountIslands } from '@cslug/vue'
import { toast } from '@cslug/vue-components'

mountIslands()

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Wait until `ok()` (polled), at most `ms`: browser events such as a dialog's close arrive asynchronously. */
const until = async (ok: () => boolean, ms = 3000) => {
  for (let t = 0; t < ms && !ok(); t += 20) await wait(20)
}
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
const results: Record<string, unknown> = {}

async function run() {
  // a dialog in a server view: opened by the component script, closed by its × (a form method="dialog")
  $('.open-dialog').click()
  const dialog = $<HTMLDialogElement>('dialog.cs-dialog')
  results.dialogOpened = dialog.open
  results.focusInDialog = dialog.contains(document.activeElement)
  $<HTMLButtonElement>('dialog.cs-dialog .cs-dialog__close').click()
  await until(() => !dialog.open)
  results.dialogClosed = !dialog.open

  // the confirm dialog: its form posts DELETE with the CSRF token
  $('.open-confirm').click()
  const confirm = document.querySelectorAll<HTMLDialogElement>('dialog.cs-dialog')[1] as HTMLDialogElement
  results.confirmOpened = confirm.open
  const form = confirm.querySelector<HTMLFormElement>('form[action="/projects/1"]')
  results.confirmForm = form
    ? [form.method, new FormData(form).get('_method'), !!new FormData(form).get('_token')]
    : null
  confirm.close()

  // the menu: opens under its button, focus on the first item, arrows and typeahead move, a button item closes it
  $('.cs-menu-trigger').click()
  const menu = $('.cs-menu')
  results.menuOpen = menu.matches(':popover-open')
  results.menuFocus1 = document.activeElement?.classList.contains('item-edit')
  key(menu, 'ArrowDown')
  results.menuFocus2 = document.activeElement?.classList.contains('item-archive')
  key(menu, 'd')
  results.menuTypeahead = document.activeElement?.classList.contains('item-delete')
  key(menu, 'ArrowDown')
  results.menuWraps = document.activeElement?.classList.contains('item-edit')
  results.menuExpanded = $('.cs-menu-trigger').getAttribute('aria-expanded')
  $('.item-archive').click()
  await until(() => !menu.matches(':popover-open'))
  results.menuClosedAfterItem = !menu.matches(':popover-open')

  // tabs: click, arrow keys, remembered in the hash
  const tabs = document.querySelectorAll<HTMLElement>('[data-cs-tabs="t"] [role="tab"]')
  tabs[1]?.click()
  results.tabClicked = [
    tabs[1]?.getAttribute('aria-selected'),
    $('.panel-2').closest('[role="tabpanel"]')?.hasAttribute('hidden'),
    $('.panel-1').closest('[role="tabpanel"]')?.hasAttribute('hidden'),
  ]
  key(tabs[1] as HTMLElement, 'ArrowRight')
  results.tabArrow = [tabs[2]?.getAttribute('aria-selected'), document.activeElement === tabs[2], location.hash]

  // accordion: native details, one open at a time
  const items = document.querySelectorAll<HTMLDetailsElement>('.cs-accordion__item')
  ;(document.querySelectorAll('.cs-accordion__item summary')[1] as HTMLElement).click()
  await until(() => !!items[1]?.open && !items[0]?.open)
  results.accordion = [items[0]?.open, items[1]?.open]

  // dismissible alert
  $('.the-alert .cs-alert__close').click()
  results.alertGone = !$('.the-alert')

  // the island: Vue handles its dialog (v-model:open) and tabs (v-model); the component script leaves them alone
  $('.island-open').click()
  await until(() => $('.island').dataset.open === 'true')
  const islandDialog = $<HTMLDialogElement>('.island dialog')
  results.islandDialogOpen = [islandDialog.open, $('.island').dataset.open]
  ;(islandDialog.querySelector('.cs-dialog__close') as HTMLElement).click()
  await until(() => $('.island').dataset.open === 'false')
  results.islandDialogClosed = [$('.island').dataset.open, $('.island').dataset.closed]
  const islandTabs = document.querySelectorAll<HTMLElement>('.island [role="tab"]')
  islandTabs[1]?.click()
  await until(() => $('.island').dataset.tab === '1')
  results.islandTab = [$('.island').dataset.tab, islandTabs[1]?.getAttribute('aria-selected')]

  // a form in an island: live validation on blur (on the server: .validates), then a submit
  const email = $<HTMLInputElement>('.reg-email')
  email.value = 'nope'
  email.dispatchEvent(new Event('input'))
  email.dispatchEvent(new FocusEvent('blur'))
  await until(() => !!$('.reg .cs-field__error'))
  results.liveError = [$('.reg .cs-field__error')?.textContent, email.getAttribute('aria-invalid')]
  email.value = 'ada@example.com'
  email.dispatchEvent(new Event('input'))
  $('.reg-submit').click()
  await until(() => $('.reg').dataset.done === 'yes')
  results.submitted = [$('.reg').dataset.done, !$('.reg .cs-field__error')]

  // the app shell: collapse (remembered), the mobile drawer opened and closed
  const shell = $('[data-cs-shell]')
  $('[data-cs-sidebar-toggle]').click()
  results.shellCollapsed = ['collapsed' in shell.dataset, localStorage.getItem('cs-sidebar')]
  $('[data-cs-sidebar-toggle]').click()
  results.shellExpanded = ['collapsed' in shell.dataset, localStorage.getItem('cs-sidebar')]
  $('[data-cs-sidebar-open]').click()
  const opened = 'mobileOpen' in shell.dataset
  $('[data-cs-sidebar-close]').click()
  results.shellDrawer = [opened, 'mobileOpen' in shell.dataset]
  results.navCurrent = $('.cs-nav-item')?.getAttribute('aria-current')

  // a selectable table: select all, then none
  const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[name="ids[]"]'))
  $('[data-cs-select-all]').click()
  const all = boxes().filter((b) => b.checked).length
  $('[data-cs-select-all]').click()
  results.selectAll = [all, boxes().filter((b) => b.checked).length, boxes()[0]?.form?.getAttribute('method')]

  // a chart hydrated as an island (imported by name from the package): hovering shows a tooltip and a crosshair
  await until(
    () => !!document.querySelector('cslug-island[data-island^="pkg:@cslug/vue-components/"][data-mounted="true"]'),
  )
  const hits = document.querySelectorAll('.cs-chart__hit')
  hits[1]?.dispatchEvent(new MouseEvent('mouseenter'))
  await until(() => !!$('.cs-chart__tooltip'))
  results.chartTooltip = [$('.cs-chart__tooltip-title')?.textContent, !!$('.cs-chart__crosshair')]

  // comboboxes (in the island): type to filter, arrows and Enter choose; with search, options come from the server
  const typeIn = (input: HTMLInputElement, text: string) => {
    input.focus()
    input.value = text
    input.dispatchEvent(new Event('input'))
  }
  const cbStatic = $<HTMLInputElement>('.cb-static input[role="combobox"]')
  typeIn(cbStatic, 'ap')
  await until(() => document.querySelectorAll('.cb-static [role="option"]').length === 2) // Apple, Grape
  key(cbStatic, 'ArrowDown')
  key(cbStatic, 'Enter')
  await until(() => $('.cb-values').textContent?.startsWith('grape') ?? false)
  results.comboStatic = [
    cbStatic.value,
    $<HTMLInputElement>('.cb-static input[name="fruit"]').value,
    cbStatic.getAttribute('aria-expanded'),
  ]
  const cbSearch = $<HTMLInputElement>('.cb-search input[role="combobox"]')
  results.comboSearchInitial = cbSearch.value
  typeIn(cbSearch, 'tur')
  await until(() => $('.cb-search [role="option"]')?.textContent === 'Alan Turing')
  key(cbSearch, 'Enter')
  await until(() => $('.cb-values').textContent === 'grape|a2')
  results.comboSearch = [
    cbSearch.value,
    $('.cb-values').textContent,
    $<HTMLInputElement>('.cb-search input[name="author"]').value,
  ]
  $('.cb-search .cs-combobox__clear').click()
  await until(() => $('.cb-values').textContent === 'grape|')
  results.comboCleared = [cbSearch.value, $('.cb-values').textContent]

  // toasts from code
  toast.success('Copied', { duration: 60_000 })
  results.toast = $('.cs-toaster .cs-toast--success .cs-toast__message')?.textContent

  $('#results').textContent = JSON.stringify(results)
}

setTimeout(() => {
  run().catch((e) => {
    $('#results').textContent = `ERROR ${e}`
  })
}, 400)
