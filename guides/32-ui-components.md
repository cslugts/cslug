# UI components

`@cslug/vue-components` is a set of themed Vue components for building screens fast: buttons, dialogs, menus,
forms with live validation, layouts with a sidebar, data tables and charts. They follow cslug's view model
(guide 08): a page is rendered on the server, and only what must react in the browser does.

- **Server first.** A button, a card, a table or a chart is plain HTML or SVG: no JavaScript.
- **Native behaviour.** Dialogs, drawers, menus, popovers, tabs and toasts use the browser's own `<dialog>`,
  `popover` and `<details>`, plus one small script (a few KB) that cslug adds only to pages that use them. They
  work in server views, with any slot content.
- **Reactive in islands.** Inside a component you hydrate (`hydrate="load"`), the same components are ordinary
  Vue: `v-model`, `v-model:open`, events.
- **Yours when you want.** Import them from the package and they are upgraded with cslug; or copy one into your
  app with `cslug ui:add` and change anything.

> Status (decision D21): **available** — everything in this guide. The starter kit (`apps/starter-kit`) uses them.
> The sections about those are their specification.

## Setup

```bash
cslug add vue-components   # bun add @cslug/vue-components; its provider (the ui:* commands); the theme import
```

```ts
// resources/client.ts
import { mountIslands } from '@cslug/vue'
import '@cslug/vue-components/theme.css' // the tokens, before your own styles
import './styles/app.scss'

mountIslands()
```

Then use them in any view, layout or component:

```vue
<!-- resources/views/home.vue -->
<script setup lang="ts">
import { Button, Card } from '@cslug/vue-components'
</script>

<template>
  <Card title="Welcome" description="Your first project">
    <p>Nothing here yet.</p>
    <template #footer>
      <Button href="/projects/new">New project</Button>
    </template>
  </Card>
</template>
```

`<Assets>` in your layout (guide 08) adds the component script only when the page rendered a component that needs
it (a dialog, a menu…). A page of cards and tables ships no JavaScript.

## Owning a component

```bash
cslug ui:add button,alert       # → resources/components/ui/button.vue, alert.vue (and what they use)
cslug ui:diff button            # what changed upstream since you copied it (- yours, + the package's)
cslug ui:add button --force     # take the new version
```

A copy is a normal component of your app: import it from `#components/ui/button.vue`. Its helpers (icons,
`variants()`, and later focus handling, keyboard navigation, positioning) still come from the package, so a copy
is mostly markup and CSS, and keeps getting fixes to the behaviour.

## Themes

Every colour, radius and spacing is a CSS variable. Override them in your own stylesheet, after the theme:

```css
/* resources/styles/app.scss */
:root {
  --cs-primary: oklch(0.55 0.2 260);
  --cs-radius: 0.75rem;
}
[data-theme='dark'] {
  --cs-bg: oklch(0.18 0.02 260);
}
```

| Token | For |
|---|---|
| `--cs-bg`, `--cs-fg` | Page background and text |
| `--cs-primary`, `--cs-primary-fg` | Main actions |
| `--cs-muted`, `--cs-muted-fg`, `--cs-accent` | Secondary surfaces, hovers |
| `--cs-danger`, `--cs-warning`, `--cs-success` (each with `-fg`) | States |
| `--cs-border`, `--cs-ring` | Borders, focus rings |
| `--cs-chart-1` … `--cs-chart-8` | Chart series |
| `--cs-radius`, `--cs-font`, `--cs-density` | Shape, type, spacing (`compact` for admin screens) |

Dark mode follows the system (`prefers-color-scheme`) unless the page sets `data-theme="dark"` or `"light"` on
`<html>`; `<ThemeToggle />` switches it and remembers the choice. `cslug ui:theme zinc` (also `neutral`, `slate`,
`blue`, `green`, `rose`, `violet`) writes a preset's tokens to `resources/styles/theme.css` and imports it after the
theme; keep editing it there. `<ThemeScript />` in your layout's `<head>` applies a stored light/dark choice before
the page paints.

Components use `@layer cslug.components`, so your own CSS wins without `!important`.

**With Tailwind** (`cslug add tailwind`), import the preset as well and the tokens become utilities
(`bg-primary`, `text-muted-fg`, `rounded-cs`):

```css
/* resources/styles/tailwind.css */
@import 'tailwindcss';
@import '@cslug/vue-components/tailwind.css';
```

## Base components

```vue
<script setup lang="ts">
import { Alert, Avatar, Badge, Button, Card, Icon, Kbd, Separator, Skeleton, Spinner } from '@cslug/vue-components'
defineProps<{ user: { name: string; avatarUrl: string | null } }>()
</script>

<template>
  <Button>Save</Button>
  <Button variant="secondary" size="sm">Cancel</Button>
  <Button variant="danger" :loading="true">Delete</Button>
  <Button variant="ghost" href="/settings"><Icon name="settings" /> Settings</Button>

  <Badge>Draft</Badge> <Badge variant="success">Paid</Badge>
  <Alert variant="warning" title="Trial ends soon">Add a card before Friday.</Alert>
  <Avatar :src="user.avatarUrl" :name="user.name" />
  <Kbd>⌘K</Kbd> <Spinner /> <Skeleton class="h-4 w-32" /> <Separator />
</template>
```

| Component | Props |
|---|---|
| `Button` | `variant` (`primary`, `secondary`, `outline`, `ghost`, `danger`, `link`), `size` (`sm`, `md`, `lg`, `icon`), `href` (renders `<a>`), `type`, `loading`, `disabled` |
| `Badge` | `variant` (`default`, `secondary`, `outline`, `success`, `warning`, `danger`, `info`) |
| `Card` | `title`, `description`; slots `default`, `header`, `footer`, `actions` |
| `Alert` | `variant` (`info`, `success`, `warning`, `danger`), `title`, `dismissible` (a close button; in a server view it uses the component script) |
| `Avatar` | `src`, `name` (initials when there is no image), `size` (`sm`, `md`, `lg` or a CSS length) |
| `Icon` | `name` (69 icons from Lucide, ISC: `IconName` lists them), `size`, `label` (else decorative) |
| `Spinner`, `Separator`, `Skeleton`, `Kbd`, `VisuallyHidden` | |
| `ThemeToggle`, `ThemeScript` | Light and dark (above) |

`variants()` is the helper the components use to map props to classes; use it in your own components:

```ts
import { variants } from '@cslug/vue-components'

const pill = variants('pill', { tone: { calm: 'pill-calm', loud: 'pill-loud' } }, { tone: 'calm' })
pill({ tone: 'loud' }) // 'pill pill-loud'
```

## Overlays and navigation

```vue
<script setup lang="ts">
import { Button, ConfirmDialog, Dialog, DropdownMenu, Icon, MenuItem, Tab, Tabs, Tooltip } from '@cslug/vue-components'
import { route } from '@cslug/vue'
defineProps<{ id: string }>()
</script>

<template>
  <Dialog title="Invite a teammate" description="They get an email with a link.">
    <template #trigger><Button>Invite</Button></template>
    <form method="post" action="/invites">…</form>
  </Dialog>

  <ConfirmDialog title="Delete this project?" :action="route('projects.destroy', { id })" method="delete"
    confirm="Delete" variant="danger">
    <template #trigger><Button variant="danger">Delete</Button></template>
    It cannot be undone.
  </ConfirmDialog>

  <DropdownMenu label="Actions">
    <MenuItem :href="route('projects.edit', { id })">Edit</MenuItem>
    <MenuItem :action="route('projects.archive', { id })" method="post">Archive</MenuItem>
  </DropdownMenu>

  <Tabs remember="project">
    <Tab title="Overview">…</Tab>
    <Tab title="Activity">…</Tab>
  </Tabs>

  <Tooltip text="Copied to the clipboard"><Button size="icon"><Icon name="copy" /></Button></Tooltip>
</template>
```

| Component | Built on | Notes |
|---|---|---|
| `Dialog`, `ConfirmDialog` | `<dialog>` | Focus trapped, Esc closes, focus returns to the trigger; `title`, `description`, `size` (`sm` … `xl`, `full`), `dismissible` (backdrop click, default true), `hideClose`; slots `trigger`, `default`, `footer`. `ConfirmDialog` posts a form (`action`, `method`: CSRF token and `_method` added), or emits `confirm` without `action` |
| `Drawer` | `<dialog>` | `side` (`left`, `right` default, `top`, `bottom`) |
| `Popover` | `popover` | `side`, `align`; positioned next to the trigger, flips at the viewport edge; a click outside closes it |
| `Tooltip` | CSS | `text`, `side`; shown on hover and focus, no script |
| `DropdownMenu`, `MenuItem`, `MenuSeparator` | `popover` | `label` (or a `trigger` slot), `align`, `variant`; arrow keys, Home, End, typeahead; an item is a link (`href`), a form post (`action`, `method`) or a button (`@select`), with `icon`, `variant="danger"`, `disabled` |
| `Tabs`, `Tab` | buttons + panels | Arrow keys, Home, End; `remember="key"` keeps the tab in the URL hash; `vertical`; `Tab` takes `title`, `disabled` |
| `Accordion`, `AccordionItem` | `<details name>` | No script; `multiple` lets several stay open; `AccordionItem` takes `title`, `open` |
| `Breadcrumbs` | links | `items: { label, href? }[]`, the last is the current page |
| `Pagination` | links | A `Page` from a repository (guide 09) or its `meta`; keeps the query string, sets `?page=` (`param`) |
| `Toaster`, `toast()` | | See below |

Dialogs, popovers, menus, tabs and dismissible alerts work in server views thanks to the component script (a few KB,
added only to the pages that use them). In an island they are plain Vue: control a dialog with `v-model:open`
(`<Dialog v-model:open="editing">`) and listen to `@close`; tabs take `v-model` (the index).

### Toasts

Put `<Toaster />` in your layout. It shows the flash messages of a redirect (`redirect().with('success',
'Saved')`, guide 06: keys `success`, `error`, `warning`, `info`) with no JavaScript needed; they fade after
`duration` (5 s), and hovering keeps them. An island can raise more:

```ts
import { toast } from '@cslug/vue-components'

toast.success('Saved')
toast.error('Could not reach the server', { duration: 8000 })
```

## Forms

`Field` gives a control its label, hint and error, wires `id`, `aria-invalid` and `aria-describedby`, and reads
its value and error from the form around it.

**Without JavaScript**, a `Form` posts like any HTML form (with the CSRF token), and after a 422 the redirect back
fills the fields with the old input and their errors (guide 08, "Forms without JavaScript"):

```vue
<!-- resources/views/auth/register.vue -->
<script setup lang="ts">
import { Button, Field, Form, Input } from '@cslug/vue-components'
import { route } from '@cslug/vue'
</script>

<template>
  <Form :action="route('register.store')">
    <Field name="name" label="Name"><Input autocomplete="name" /></Field>
    <Field name="email" label="Email" hint="We never share it."><Input type="email" /></Field>
    <Field name="password" label="Password"><Input type="password" /></Field>
    <Button type="submit">Create my account</Button>
  </Form>
</template>
```

**In an island**, pass a `useForm()` (guide 08): fields bind to it, check themselves on blur (live validation,
guide 07), and the submit button shows the `processing` state:

```vue
<!-- resources/components/register-form.vue -->
<script setup lang="ts">
import { Button, Field, Form, Input, Switch } from '@cslug/vue-components'
import { route, useForm } from '@cslug/vue'

const form = useForm(
  { name: '', email: '', password: '', newsletter: false },
  { action: route('register.store'), validate: 'both' },
)
const welcome = () => window.location.assign(route('dashboard'))
</script>

<template>
  <Form :form="form" @success="welcome">
    <Field name="name" label="Name"><Input /></Field>
    <Field name="email" label="Email"><Input type="email" /></Field>
    <Field name="password" label="Password"><Input type="password" /></Field>
    <Field name="newsletter" label="Send me product news"><Switch /></Field>
    <Button type="submit">Create my account</Button>
  </Form>
</template>
```

With `validate: 'both'`, a field is checked in the browser with the server's schema as soon as it loses focus,
then on the server when the route `.validates()` (an email already taken shows before the form is sent).

| Control | Notes |
|---|---|
| `Input` | Any `type`: `email`, `password`, `number` (a number in the form), `date`, `datetime-local` (native pickers), `file` (with `form.validateFiles()` file rules run live); `prefix` / `suffix` slots |
| `Textarea` | `rows` |
| `Select` | Native `<select>`; `options` as `[{ value, label, disabled? }]` or `<option>`s in the slot; `placeholder` |
| `Checkbox`, `Switch` | Their own `label` (or slot); post `1` when checked |
| `RadioGroup` | `options`, `inline`; labelled by its `Field` |
| `Combobox` | Type to choose: `options`, or `search` (a URL answering `?q=` with `[{ value, label }]`), `selectedLabel` (the current value's label with `search`), `clearable`; arrows, Enter, Escape. Reactive: use it in an island |
| `MoneyInput` | `currency` (and `locale`): typed as `12.50`, posted and stored in minor units (`1250`, guide 26) |
| `FieldGroup` | Fields side by side (`cols`, one column on small screens) |

Outside a `Field` a control is a plain one: give it `name` and `v-model` yourself. A `Button type="submit"` inside
a `Form` with a `useForm()` form shows a spinner while it submits; the form's non-field error (`form.error`: a 500,
a lost connection) shows above the fields. `Form` emits `success` (the response) and `error` (the errors); with an
`action` prop it posts there, else to the form's own `action` option.

## Layouts

```vue
<!-- resources/views/layouts/app.vue -->
<script setup lang="ts">
import { AppShell, DropdownMenu, MenuItem, NavItem, NavGroup, ThemeScript, ThemeToggle, Toaster } from '@cslug/vue-components'
import { Assets, route, useRequest } from '@cslug/vue'
defineProps<{ title: string }>()
const { user } = useRequest() // the signed-in user (guide 15)
</script>

<template>
  <html lang="en">
    <head><title>{{ title }}</title><ThemeScript /><Assets entry="client" /></head>
    <body>
      <AppShell :title="title">
        <template #brand>Acme</template>
        <template #nav>
          <NavItem :href="route('dashboard')" icon="home">Dashboard</NavItem>
          <NavGroup title="Sales">
            <NavItem :href="route('orders.index')" icon="receipt">Orders</NavItem>
            <NavItem :href="route('customers.index')" icon="users">Customers</NavItem>
          </NavGroup>
        </template>
        <template #top>
          <ThemeToggle />
          <DropdownMenu :label="user?.name" align="end" variant="ghost">
            <MenuItem :action="route('logout')" icon="log-out">Log out</MenuItem>
          </DropdownMenu>
        </template>
        <slot />
      </AppShell>
      <Toaster />
    </body>
  </html>
</template>
```

`AppShell` has a sidebar that collapses to icons (remembered in the browser, restored before the page paints) and
becomes a drawer on small screens, a top bar, and the page. The current page's `NavItem` is marked from the request
URL (`aria-current="page"`, also for the pages below it unless `exact`). Its `aside` slot adds a right panel.

| Component | Props |
|---|---|
| `AppShell` | `title`, `collapsible` (default true), `sidebar` (`left`, `right`, `none`), `label` (of the navigation); slots `brand`, `nav`, `user`, `top`, `aside`, `default` |
| `NavItem`, `NavGroup` | `href`, `icon`, `exact`, `active` (overrides the URL check), `badge`; `NavGroup` takes a `title` |
| `PageHeader` | `title`, `description`; slots `breadcrumbs`, `actions` |
| `Container` | `size` (`sm` … `xl`, `full`) |
| `Grid` | `cols` (`"1 md:2 xl:4"`: per breakpoint), `gap` |
| `Stack`, `Cluster` | `gap`, `align`, `justify` (vertical; wrapping row) |
| `Split` | `side` width (`"18rem"`), `reverse`: a main column and a side column, stacked on mobile |
| `Section`, `EmptyState` | `title`, `description`; `EmptyState` takes an `icon` and an action slot |
| `AuthLayout` | A centred card for sign-in pages: `title`, `description`; slots `brand`, `default`, `footer` |

`Grid`, `Stack`, `Cluster`, `Split` and `Container` take `as` (the element, default `div`); a numeric `gap` is in
steps of 0.25rem (`gap="6"` = 1.5rem). Their CSS is in the theme, so `ui:add` does not copy them.

## Data tables

A `DataTable` is driven by the URL: sorting, filtering and pages are links and a GET form, so it works without
JavaScript and the back button keeps its state. `tableQuery()` reads that query string and runs it against a
repository (guide 09):

```ts
// app/controllers/customer-controller.ts
import { inject } from '@cslug/core'
import type { HttpContext } from '@cslug/http'
import { view } from '@cslug/vue'
import { tableQuery } from '@cslug/vue-components/server'
import { CustomerRepository } from '#app/repositories/customer-repository'
import CustomersIndex from '#views/customers/index.vue'

@inject(CustomerRepository)
export class CustomerController {
  constructor(private readonly customers: CustomerRepository) {}

  async index(ctx: HttpContext) {
    const table = await tableQuery(this.customers, ctx.request, {
      search: ['name', 'email'],
      sortable: ['name', 'createdAt'],
      filters: { plan: ['free', 'pro'] },
      perPage: 25,
    })
    return view(CustomersIndex, { table })
  }
}
```

```vue
<!-- resources/views/customers/index.vue -->
<script setup lang="ts">
import { Badge, DataTable, type TableResult } from '@cslug/vue-components'
import type { Customer } from '#app/tables'
defineProps<{ table: TableResult<Customer> }>()
</script>

<template>
  <DataTable :table="table" :columns="[
    { key: 'name', label: 'Name', sortable: true },
    { key: 'email', label: 'Email' },
    { key: 'plan', label: 'Plan' },
    { key: 'createdAt', label: 'Since', format: 'date', sortable: true },
  ]">
    <template #cell-plan="{ row }"><Badge>{{ row.plan }}</Badge></template>
    <template #row-actions="{ row }"><a :href="`/customers/${row.id}`">Open</a></template>
  </DataTable>
</template>
```

`tableQuery()` reads `?q=` (searched in the `search` columns, case-insensitive), the filters (`?plan=pro`: only the
listed values, or any with `true`), `?sort=name` / `?sort=-name` (only `sortable` columns, else `defaultSort`),
`?page=` and `?perPage=` (capped by `maxPerPage`, 100). `scope: (q) => q.where({ ownerId: user.id })` narrows the
query first. The result (`TableResult`) holds the rows, `meta` (page, perPage, total, lastPage), and the state the
table shows.

Columns take `label` (default: the key in words), `sortable`, `format` (`date`, `datetime`, `money` with `currency`
for minor units, `number`, `boolean`, or a function), `align` (`start`, `center`, `end`), and a `#cell-<key>` slot
(`{ row, value }`). `#row-actions` adds a last column, `#empty` replaces "Nothing here.".

`selectable` adds a checkbox per row and a select-all; the `#bulk` slot gets the id of a POST form that the checked
rows' `ids[]` belong to:

```vue
<DataTable :table="table" :columns="columns" selectable>
  <template #bulk="{ form }">
    <Button type="submit" :form="form" :formaction="route('customers.archive')" variant="outline">Archive</Button>
  </template>
</DataTable>
```

Free-text filters (`true`) show an input, listed ones a select (`filterLabels` names the values). `DescriptionList`
shows one record's fields: `items: { label, value }[]`, or a `#value-<key>` slot for a value of your own.

## Charts

Charts are SVG drawn on the server: they appear with the page, print, and need no JavaScript. Add `hydrate` to
get tooltips and a crosshair.

```vue
<script setup lang="ts">
import { BarChart, DonutChart, Grid, LineChart, Sparkline, StatCard } from '@cslug/vue-components'
import type { Money } from '@cslug/core'
defineProps<{
  mrr: Money
  growth: number
  signups: { day: string; free: number; paid: number }[]
  plans: { plan: string; count: number }[]
}>()
</script>

<template>
  <Grid cols="1 md:2 xl:4">
    <StatCard label="MRR" :value="mrr" :trend="growth" :spark="signups.map((d) => d.paid)" />
  </Grid>
  <LineChart :data="signups" x="day" :y="['free', 'paid']" :height="240" hydrate="visible" />
  <BarChart :data="signups" x="day" :y="['free', 'paid']" stacked />
  <DonutChart :data="plans" label="plan" value="count" />
  <Sparkline :values="[3, 5, 4, 8, 9]" />
</template>
```

| Chart | Props |
|---|---|
| `LineChart`, `AreaChart` | `data`, `x`, `y` (one key or several: one series each), `labels` (series names), `curve` (`smooth`, the default, never overshoots; `linear`), `stacked` |
| `BarChart` | `data`, `x`, `y`, `labels`, `stacked`, `horizontal` |
| `PieChart`, `DonutChart` | `data`, `label`, `value`, `size`; a donut shows the total (or `center`) in the middle |
| `Sparkline` | `values`, `width`, `height`, `color`, `label` |
| `StatCard` | `label`, `value` (a number or `Money`), `trend` (percent; `invert` when down is good), `spark`, `hint` |
| `ProgressRing` | `value` (0–1), `label`, `size` |

The cartesian charts take `height` (in their own units: they are 600 wide and scale to their container), `colors`
(default `--cs-chart-1…8`), `format` for values (`number`, `compact`, `money` with `currency`: values in minor units,
`percent`: 0.12 → 12%, or a function), `xFormat` (`date`, or a function; `YYYY-MM-DD` values are dates anyway), and
`title`. Each point, bar and slice has an SVG `<title>`, which browsers show on hover with no script; the data is
also in a table behind "Show data" for screen readers. Hydrated, a chart shows a tooltip and a crosshair. Dates and
money are formatted in the request's locale (guide 16). The engine (`niceTicks`, `linear`, `band`, `monotonePath`,
`areaPath`, `arcPath`, `stack`) is exported for charts of your own.

## Testing

Components render to HTML like the rest of your views, so `testApp()`'s HTML assertions see them:

```ts
import { expect, test } from 'bun:test'
import { testApp } from '@cslug/testing'

const t = testApp()

test('the customers table sorts by name', async () => {
  const html = await (await t.get('/customers?sort=name').assertOk()).body()
  expect(html.indexOf('Ada')).toBeLessThan(html.indexOf('Grace'))
})
```

## Reference

```ts
import { variants, toast, Button, Card, Dialog, Drawer, ConfirmDialog, DropdownMenu, MenuItem, Tabs, Tab, Toaster,
  Form, Field, FieldGroup, Input, Textarea, Select, Checkbox, Switch, RadioGroup, MoneyInput, AppShell, NavItem,
  NavGroup, PageHeader, Section, EmptyState, AuthLayout, Grid, Stack, Cluster, Split, Container, DataTable,
  DescriptionList, LineChart, AreaChart, BarChart, PieChart, DonutChart, Sparkline, StatCard, ProgressRing,
  type TableResult, type TableColumn } from '@cslug/vue-components'
import { tableQuery } from '@cslug/vue-components/server'
```

| | |
|---|---|
| `@cslug/vue-components` | The components above, `variants()`, `toast` |
| `@cslug/vue-components/server` | `tableQuery(repository, request, { search, sortable, defaultSort, filters, perPage, maxPerPage, scope })` → `TableResult` (needs `@cslug/database`) |
| `@cslug/vue-components/theme.css`, `tailwind.css` | Tokens and component styles; the Tailwind preset |
| `@cslug/vue-components/provider` | `VueComponentsProvider` (the `ui:*` commands), `registry`, `themes` |
| `cslug add vue-components` | Installs it, lists the provider, imports the theme |
| `cslug ui:add <names,… \| all> [--force]`, `ui:diff [name]`, `ui:theme <preset>` | Copy, compare, theme |

Package docs: `packages/vue-components/docs`. Decision: D21 in `docs/decisions.md`.
