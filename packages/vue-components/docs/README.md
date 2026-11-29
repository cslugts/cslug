# @cslug/vue-components

`cslug add vue-components` installs it, lists `VueComponentsProvider` (from `@cslug/vue-components/provider`: the
`ui:*` commands) and imports the theme in `resources/client.ts`, before the app's own styles.

## How it fits @cslug/vue

The components are `.vue` files in the package. `@cslug/vue` compiles them like the app's own and, through the
`cslug` field of this package's `package.json`, knows the file behind each named export (so `<Button hydrate>`
imported from the package is an island, id `pkg:@cslug/vue-components/src/components/button`) and the browser
script (`src/runtime/index.ts`).

Each component's CSS is in its own `<style>` block, inside `@layer cslug.components`: a page carries the CSS of the
components it rendered, nothing more. `theme/theme.css` declares the layer order (`cslug.tokens, cslug.components`)
and the `--cs-*` tokens, light and dark (system preference, overridden by `data-theme` on `<html>`).

## The component script

A component that needs a browser behaviour calls `useRuntime('@cslug/vue-components')` while rendering on the server;
`<Assets>` then adds the script to that page only. The script listens for clicks on `document` and acts on
`data-cs-*` attributes:

| Attribute | Does |
|---|---|
| `data-cs-theme-toggle` | Switches light and dark, stored in `localStorage` (`cs-theme`); `<ThemeScript>` in `<head>` applies it before paint |
| `data-cs-dismiss` | Removes the closest `[data-cs-dismissible]` (a dismissible `Alert`) |
| `data-cs-dialog-open="<id>"` | Opens that `<dialog>` with `showModal()`; a click on the backdrop of a `[data-cs-dismissible-backdrop]` dialog closes it |
| `data-cs-popover="<id>"`, `data-cs-menu="<id>"` | Toggles that `popover` next to the trigger (`place()`: flips at the edges); a menu focuses its first item |
| `[role="menu"]` keydown | Arrow keys, Home, End, typeahead (`menuKeydown`); a button item closes the menu |
| `[data-cs-tabs] [role="tab"]` | Click and arrow keys select a tab (`selectTab`: roving tabindex, panels); `data-cs-tabs="key"` keeps it in the hash, restored on load |
| `data-cs-select-all` | `DataTable`: checks or unchecks every row's `ids[]` box in the same table |
| `data-cs-sidebar-toggle`, `data-cs-sidebar-open`, `data-cs-sidebar-close` | `AppShell`: collapse (stored in `localStorage`, `cs-sidebar`; an inline script restores it before paint, with the CSP nonce), the mobile drawer (a link in it closes it) |

A dialog reports its closing to `v-model:open` once, whichever way it closed: its own `close()`, a `method="dialog"`
form (the ×, Cancel), Escape, the backdrop, or the native `close` event (which some browsers do not fire for
`dialog.close()`).

Accordions (`<details name>`), tooltips (CSS) and toasts from flash messages (a CSS animation fades them) need no
script.

Elements inside `<cslug-island>` are left alone: there, the component's own Vue handlers do the same. Later
features add handlers with `onClick(selector, handler)` from `@cslug/vue-components/runtime`.

## Copies

`cslug ui:add button,alert` copies the files listed in `src/registry.ts` (and the components they use) to
`resources/components/ui/`, rewriting their `'../lib'` import to `'@cslug/vue-components'`: a copy keeps the helpers
(icons, `variants()`, the theme functions) from the package. `ui:diff` compares a copy with the package's current
version (`-` yours, `+` the package's); `ui:theme <preset>` writes `resources/styles/theme.css` and imports it after
the theme.

## Icons

`src/icons.ts` holds the inner SVG of 69 Lucide icons (24×24, stroked), checked to contain only shapes. `<Icon>` is
a render function because Vue's compiled server render lowercases SVG attributes (`viewBox`) when attributes are
merged.

## Forms

`Form` provides a context (`src/field.ts`); `Field` adds the field's id, name, error and ARIA ids; a control calls
`useControl()`. A control's value is, in order: its `v-model`; with a `useForm()` form, `form.data[name]` (dotted
names reach nested data); else the old input of the last failed post (`useRequest().old`). Its error is
`form.errors[name]` or the flashed `useRequest().errors[name]`. On blur, a bound control calls `form.touch(name)` and
`form.validate(name)`: live validation as the form is configured (`validate: 'client' | 'server' | 'both'`).

## Data tables

`tableQuery()` (`src/server.ts`, `@cslug/vue-components/server`) needs `@cslug/database`, an optional peer: it
searches with `ilike` over `column::text` (`%`, `_` escaped) across the `search` columns, filters by equality with
the allowed values only, sorts by a `sortable` column (else `defaultSort`) and pages with `Query.paginate`. Columns
are checked against the table first. `DataTable` builds every link from the request URL (`listUrl`): sorting and
filtering go back to page 1; the toolbar is a GET form that keeps the sort.

## Charts

`src/charts/engine.ts` is the math (nice ticks, linear and band scales, paths with a monotone cubic curve that
never overshoots, arcs, stacking); `chart.vue` draws the cartesian charts (`LineChart`, `AreaChart`, `BarChart` pass
their props to it) on a 600-wide `viewBox` that scales with its container. Server-rendered charts carry an SVG
`<title>` per point, bar and slice (native hover text) and a "Show data" table; hydrated (`hydrate="visible"`),
transparent hover bands drive a tooltip and a crosshair. Money values are minor units (`format: 'money'`,
`currency`); axis ticks are compact.
