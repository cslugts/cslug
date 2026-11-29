# @cslug/vue-components: API

```ts
import { Combobox, Alert, Avatar, Badge, Button, Card, Icon, Kbd, Separator, Skeleton, Spinner, ThemeScript, ThemeToggle,
  VisuallyHidden, Dialog, Drawer, ConfirmDialog, Popover, Tooltip, DropdownMenu, MenuItem, MenuSeparator, Tabs, Tab,
  Accordion, AccordionItem, Toaster, Breadcrumbs, Pagination, Form, Field, FieldGroup, Input, Textarea, Select,
  Checkbox, Switch, RadioGroup, MoneyInput, AppShell, NavItem, NavGroup, PageHeader, Section, EmptyState, AuthLayout,
  Grid, Stack, Cluster, Split, Container, DataTable, DescriptionList, columns, space, formatCell, humanize, listUrl,
  type TableColumn, LineChart, AreaChart, BarChart, PieChart, DonutChart, Sparkline, StatCard, ProgressRing,
  niceTicks, linear, band, linePath, monotonePath, areaPath, arcPath, stack, toNumber, formatValue, formatTick,
  type ValueFormat, type CartesianChartProps, useControl, type FormLike, toast, variants, cx, initials, icons, csrfToken,
  formMethod, place, togglePopover, menuKeydown, nextTab, selectTab, toggleTheme, storedTheme, applyStoredTheme,
  type IconName, type Theme, type Side, type Align } from '@cslug/vue-components'
import { tableQuery, type TableOptions, type TableResult } from '@cslug/vue-components/server'
import { VueComponentsProvider, registry, themes, copySource, lineDiff, themeCss } from '@cslug/vue-components/provider'
import { onClick, onKeydown, delegated } from '@cslug/vue-components/runtime'
```

| Component | Props | Slots | Script |
|---|---|---|---|
| `Button` | `variant` (`primary`, `secondary`, `outline`, `ghost`, `danger`, `link`), `size` (`sm`, `md`, `lg`, `icon`), `href`, `type`, `loading`, `disabled` | default | |
| `Badge` | `variant` (`default`, `secondary`, `outline`, `success`, `warning`, `danger`, `info`) | default | |
| `Card` | `title`, `description` | default, `header`, `actions`, `footer` | |
| `Alert` | `variant` (`info`, `success`, `warning`, `danger`), `title`, `dismissible`; event `dismiss` | default | when `dismissible` |
| `Avatar` | `src`, `name` (initials without a picture), `size` (`sm`, `md`, `lg` or a CSS length) | | |
| `Icon` | `name` (`IconName`), `size`, `label`, `strokeWidth` | | |
| `Spinner` | `size`, `label` (`''`: hidden from screen readers) | | |
| `Separator` | `orientation`, `decorative` | | |
| `Skeleton`, `Kbd`, `VisuallyHidden` | | | |
| `ThemeToggle` | `label` | | yes |
| `Dialog` | `title`, `description`, `open` (`v-model:open`), `size` (`sm`, `md`, `lg`, `xl`, `full`), `side`, `dismissible`, `hideClose`; events `update:open`, `close`; exposes `show()`, `close()` | `trigger`, default, `footer` | yes |
| `Drawer` | `side` (default `right`) and the `Dialog` props | same | yes |
| `ConfirmDialog` | `title`, `description`, `action`, `method`, `confirm`, `cancel`, `variant`, `open`; event `confirm` (without `action`) | `trigger`, default | yes |
| `Popover` | `side`, `align`, `label` | `trigger`, default | yes |
| `Tooltip` | `text`, `side` | default | |
| `DropdownMenu` | `label`, `align`, `variant` | `trigger`, default | yes |
| `MenuItem` | `href` \| `action` + `method` \| (button: event `select`), `icon`, `variant` (`default`, `danger`), `disabled` | default | |
| `MenuSeparator` | | | |
| `Tabs` | `modelValue` (`v-model`, index), `defaultIndex`, `remember` (hash key), `vertical`, `label` | `Tab`s | yes |
| `Tab` | `title`, `disabled` | the panel | |
| `Accordion` | `multiple` | `AccordionItem`s | |
| `AccordionItem` | `title`, `open` | default | |
| `Toaster` | `duration` (ms, default 5000) | | when there are flash messages |
| `Breadcrumbs` | `items: { label, href? }[]`, `label` | | |
| `Pagination` | `page` (a repository `Page`) or `meta` (`{ page, lastPage }`), `url`, `param` (`page`), `label` | | |
| `Form` | `form` (a `useForm()` form), `action`, `method`; events `success` (response), `error` (errors) | default | |
| `Field` | `name`, `label`, `hint`, `required` | the control | |
| `FieldGroup` | `cols` | `Field`s | |
| `Input` | `modelValue`, `name`, `id`, `type`, any `<input>` attribute | `prefix`, `suffix` | |
| `Textarea` | `modelValue`, `name`, `id`, `rows` | | |
| `Select` | `modelValue`, `name`, `id`, `options`, `placeholder` | `<option>`s | |
| `Checkbox` | `modelValue`, `name`, `id`, `label`, `value` | the label | |
| `Switch` | `modelValue`, `name`, `id`, `label` | the label | |
| `RadioGroup` | `modelValue`, `name`, `options`, `inline` | | |
| `MoneyInput` | `modelValue` (minor units), `name`, `id`, `currency`, `locale` | | |
| `Combobox` | `modelValue`, `name`, `id`, `options` or `search` (URL, `?q=` → `[{ value, label }]`), `selectedLabel`, `placeholder`, `clearable` | | (island) |
| `AppShell` | `title`, `collapsible`, `sidebar` (`left`, `right`, `none`), `label` | `brand`, `nav`, `user`, `top`, `aside`, default | yes |
| `NavItem` | `href`, `icon`, `exact`, `active`, `badge` | the label | |
| `NavGroup` | `title` | `NavItem`s | |
| `PageHeader` | `title`, `description` | `breadcrumbs`, `actions` | |
| `Section` | `title`, `description` | default, `actions` | |
| `EmptyState` | `title`, `description`, `icon` | the action | |
| `AuthLayout` | `title`, `description` | `brand`, default, `footer` | |
| `Grid` | `cols` (`"1 md:2 xl:4"`), `gap`, `as` | default | |
| `Stack`, `Cluster` | `gap`, `align`, (`Cluster`: `justify`), `as` | default | |
| `Split` | `side`, `gap`, `reverse` | default, `side` | |
| `Container` | `size` (`sm` … `xl`, `full`), `as` | default | |
| `DataTable` | `table` (a `TableResult`), `columns` (`TableColumn[]`: `key`, `label`, `sortable`, `format`, `align`, `currency`), `selectable`, `rowKey` (`id`), `url`, `searchPlaceholder`, `filterLabels` | `cell-<key>` (`{ row, value }`), `row-actions` (`{ row }`), `bulk` (`{ form }`), `empty` | when `selectable` |
| `DescriptionList` | `items: { key?, label, value?, href? }[]` | `value-<key>` | |
| `LineChart`, `AreaChart` | `CartesianChartProps` (`data`, `x`, `y`, `labels`, `height`, `colors`, `format`, `xFormat`, `currency`, `stacked`, `title`, `legend`) + `curve` | | |
| `BarChart` | `CartesianChartProps` + `horizontal` | | |
| `PieChart` | `data`, `label`, `value`, `donut`, `size`, `colors`, `format`, `currency`, `title`, `center` | | |
| `DonutChart` | the `PieChart` props, with the hole | | |
| `Sparkline` | `values`, `width`, `height`, `color`, `label` | | |
| `StatCard` | `label`, `value` (number, `Money`, text), `trend`, `invert`, `spark`, `format`, `currency`, `hint` | | |
| `ProgressRing` | `value` (0–1), `label`, `size`, `color` | | |
| `ThemeScript` | | | (inline, with the CSP nonce) |

| | |
|---|---|
| `variants(base, map, defaults?)` | `(choice?) => string`: classes for the chosen values plus `class` |
| `cx(...parts)` | Class names without the empty ones |
| `toggleTheme()`, `storedTheme()`, `applyStoredTheme()` | Light/dark in the browser |
| `VueComponentsProvider` | `cslug ui:add <names\|all> [--force]`, `ui:diff [name]`, `ui:theme <preset>` |
| `registry`, `withDependencies(names)` | What `ui:add` copies |
| `themes` | Presets: `neutral`, `zinc`, `slate`, `blue`, `green`, `rose`, `violet` |
| `toast(message, { duration?, title? })`, `toast.success/.error/.warning/.info` | A toast in the page's `Toaster` (browser) |
| `tableQuery(repository, request, options)` (`/server`) | One page of rows from `?q=`, filters, `?sort=`, `?page=`, `?perPage=` → `TableResult` (`rows`, `meta`, `sort`, `search`, `filters`, `options`) |
| `formatCell(column, row)`, `listUrl(changes, base?)`, `humanize(key)` | What `DataTable` uses: a cell's text, the list URL with query values changed (back to page 1) |
| `niceTicks(min, max, count?)`, `linear(domain, range)`, `band(count, range, padding?)`, `linePath`, `monotonePath`, `areaPath(points, base, smooth?)`, `arcPath(cx, cy, outer, inner, start, end)`, `stack(series)`, `toNumber(v)` | The chart engine |
| `formatValue(v, format, locale, currency?)`, `formatTick(…)`, `formatX(v, format)` | How charts write values |
| `columns(spec)`, `space(value, fallback)` | What `Grid` and the gaps compute (CSS variables) |
| `useControl(props, emit)` | For a control of your own inside a `Field`: `{ value, onBlur, attrs, field, form }` (value bound to the `useForm()` form, else the old input) |
| `csrfToken()`, `formMethod(method)` | The CSRF token for a component's form (server or browser); `{ method, spoof }` for `_method` |
| `place(anchor, floating, side?, align?)`, `togglePopover(trigger, popover)`, `menuKeydown(event, menu)`, `nextTab(key, i, n, vertical?)`, `selectTab(tablist, i)` | Browser behaviour shared by the script and the islands |
| `onClick(selector, handler)`, `onKeydown(selector, handler)` | In the browser script: one more delegated behaviour |
| `@cslug/vue-components/theme.css`, `/tailwind.css` | The tokens and base layer; the Tailwind preset |
