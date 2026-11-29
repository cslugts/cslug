/**
 * What `cslug ui:add <name>` copies: each component's files (under src/components/) and the components it uses,
 * copied along with it. Names are the kebab-case file names.
 */
export type RegistryEntry = { files: string[]; requires?: string[] }

export const registry: Record<string, RegistryEntry> = {
  accordion: { files: ['accordion.vue', 'accordion-item.vue'], requires: ['icon'] },
  checkbox: { files: ['checkbox.vue'], requires: ['field'] },
  field: { files: ['field.vue', 'field-group.vue'] },
  form: { files: ['form.vue'], requires: ['alert'] },
  input: { files: ['input.vue'], requires: ['field'] },
  'money-input': { files: ['money-input.vue'], requires: ['field'] },
  'radio-group': { files: ['radio-group.vue'], requires: ['field'] },
  select: { files: ['select.vue'], requires: ['field'] },
  switch: { files: ['switch.vue'], requires: ['field'] },
  textarea: { files: ['textarea.vue'], requires: ['field'] },
  breadcrumbs: { files: ['breadcrumbs.vue'], requires: ['icon'] },
  combobox: { files: ['combobox.vue'], requires: ['field'] },
  'confirm-dialog': { files: ['confirm-dialog.vue'], requires: ['dialog', 'button'] },
  'data-table': { files: ['data-table.vue'], requires: ['button', 'icon', 'pagination'] },
  'description-list': { files: ['description-list.vue'] },
  dialog: { files: ['dialog.vue'], requires: ['icon'] },
  drawer: { files: ['drawer.vue'], requires: ['dialog'] },
  'dropdown-menu': {
    files: ['dropdown-menu.vue', 'menu-item.vue', 'menu-separator.vue'],
    requires: ['button', 'icon'],
  },
  pagination: { files: ['pagination.vue'], requires: ['icon'] },
  popover: { files: ['popover.vue'] },
  tabs: { files: ['tabs.vue', 'tab.vue'] },
  toaster: { files: ['toaster.vue'], requires: ['icon'] },
  tooltip: { files: ['tooltip.vue'] },
  'app-shell': { files: ['app-shell.vue', 'nav-item.vue', 'nav-group.vue'], requires: ['icon'] },
  'auth-layout': { files: ['auth-layout.vue'] },
  'empty-state': { files: ['empty-state.vue'], requires: ['icon'] },
  'page-header': { files: ['page-header.vue'] },
  section: { files: ['section.vue'] },
  'area-chart': { files: ['area-chart.vue'], requires: ['chart'] },
  'bar-chart': { files: ['bar-chart.vue'], requires: ['chart'] },
  chart: { files: ['chart.vue'] },
  'donut-chart': { files: ['donut-chart.vue'], requires: ['pie-chart'] },
  'line-chart': { files: ['line-chart.vue'], requires: ['chart'] },
  'pie-chart': { files: ['pie-chart.vue'] },
  'progress-ring': { files: ['progress-ring.vue'] },
  sparkline: { files: ['sparkline.vue'] },
  'stat-card': { files: ['stat-card.vue'], requires: ['icon', 'sparkline'] },
  alert: { files: ['alert.vue'], requires: ['icon'] },
  avatar: { files: ['avatar.vue'] },
  badge: { files: ['badge.vue'] },
  button: { files: ['button.vue'], requires: ['spinner'] },
  card: { files: ['card.vue'] },
  icon: { files: ['icon.vue'] },
  kbd: { files: ['kbd.vue'] },
  separator: { files: ['separator.vue'] },
  skeleton: { files: ['skeleton.vue'] },
  spinner: { files: ['spinner.vue'] },
  'theme-script': { files: ['theme-script.vue'] },
  'theme-toggle': { files: ['theme-toggle.vue'], requires: ['icon'] },
  'visually-hidden': { files: ['visually-hidden.vue'] },
}

/** A name and everything it requires, each once, dependencies first. */
export function withDependencies(names: string[]): string[] {
  const out: string[] = []
  const visit = (name: string) => {
    if (out.includes(name)) return
    const entry = registry[name]
    if (!entry) throw new Error(`Unknown component "${name}". Available: ${Object.keys(registry).join(', ')}`)
    for (const dep of entry.requires ?? []) visit(dep)
    out.push(name)
  }
  for (const name of names) visit(name)
  return out
}
