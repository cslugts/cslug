/**
 * @cslug/vue-components: themed Vue components for cslug (guide 32). Server first: most render as plain HTML; the
 * few that need a browser behaviour ask for this package's small script on the pages that use them, and work in
 * server views with any slot content. Inside an island they are ordinary reactive Vue.
 */

export {
  arcPath,
  areaPath,
  band,
  labelStep,
  linear,
  linePath,
  monotonePath,
  niceTicks,
  type Point,
  stack,
  toNumber,
} from './charts/engine'
export { formatTick, formatValue, formatX, type ValueFormat } from './charts/format'
export type { CartesianChartProps } from './charts/types'
export { default as Accordion } from './components/accordion.vue'
export { default as AccordionItem } from './components/accordion-item.vue'
export { default as Alert } from './components/alert.vue'
export { default as AppShell } from './components/app-shell.vue'
export { default as AreaChart } from './components/area-chart.vue'
export { default as AuthLayout } from './components/auth-layout.vue'
export { default as Avatar } from './components/avatar.vue'
export { default as Badge } from './components/badge.vue'
export { default as BarChart } from './components/bar-chart.vue'
export { default as Breadcrumbs } from './components/breadcrumbs.vue'
export { default as Button } from './components/button.vue'
export { default as Card } from './components/card.vue'
export { default as Checkbox } from './components/checkbox.vue'
export { default as Combobox } from './components/combobox.vue'
export { default as ConfirmDialog } from './components/confirm-dialog.vue'
export { default as DataTable } from './components/data-table.vue'
export { default as DescriptionList } from './components/description-list.vue'
export { default as Dialog } from './components/dialog.vue'
export { default as DonutChart } from './components/donut-chart.vue'
export { default as Drawer } from './components/drawer.vue'
export { default as DropdownMenu } from './components/dropdown-menu.vue'
export { default as EmptyState } from './components/empty-state.vue'
export { default as Field } from './components/field.vue'
export { default as FieldGroup } from './components/field-group.vue'
export { default as Form } from './components/form.vue'
export { default as Icon } from './components/icon.vue'
export { default as Input } from './components/input.vue'
export { default as Kbd } from './components/kbd.vue'
export { default as LineChart } from './components/line-chart.vue'
export { default as MenuItem } from './components/menu-item.vue'
export { default as MenuSeparator } from './components/menu-separator.vue'
export { default as MoneyInput } from './components/money-input.vue'
export { default as NavGroup } from './components/nav-group.vue'
export { default as NavItem } from './components/nav-item.vue'
export { default as PageHeader } from './components/page-header.vue'
export { default as Pagination } from './components/pagination.vue'
export { default as PieChart } from './components/pie-chart.vue'
export { default as Popover } from './components/popover.vue'
export { default as ProgressRing } from './components/progress-ring.vue'
export { default as RadioGroup } from './components/radio-group.vue'
export { default as Section } from './components/section.vue'
export { default as Select } from './components/select.vue'
export { default as Separator } from './components/separator.vue'
export { default as Skeleton } from './components/skeleton.vue'
export { default as Sparkline } from './components/sparkline.vue'
export { default as Spinner } from './components/spinner.vue'
export { default as StatCard } from './components/stat-card.vue'
export { default as Switch } from './components/switch.vue'
export { default as Tab } from './components/tab.vue'
export { default as Tabs } from './components/tabs.vue'
export { default as Textarea } from './components/textarea.vue'
export { default as ThemeScript } from './components/theme-script.vue'
export { default as ThemeToggle } from './components/theme-toggle.vue'
export { default as Toaster } from './components/toaster.vue'
export { default as Tooltip } from './components/tooltip.vue'
export { default as VisuallyHidden } from './components/visually-hidden.vue'
export {
  type Align,
  menuItems,
  menuKeydown,
  nextTab,
  pageCsrfToken,
  place,
  type Side,
  selectTab,
  togglePopover,
} from './dom'
export {
  FIELD,
  type FieldContext,
  FORM,
  type FormContext,
  type FormLike,
  getPath,
  provideForm,
  serverInput,
  setPath,
  useControl,
} from './field'
export { Cluster, Container, columns, Grid, Split, Stack, space } from './layout'
export {
  applyStoredTheme,
  csrfToken,
  cx,
  formMethod,
  type IconName,
  icons,
  initials,
  storedTheme,
  type Theme,
  toggleTheme,
  variants,
} from './lib'
export type { QuerySource, TableOptions, TableResult } from './server'
export { type ColumnFormat, formatCell, humanize, listUrl, type TableColumn, valueAt } from './table'
export { type ToastKind, type ToastOptions, toast } from './toast'
