# Admin panels

`@cslug/admin` builds a back office from your repositories: a list with search, sorting, filters and pages, a
detail page, create and edit forms with live validation, deletion, bulk actions and dashboards. You describe each
**resource** (its fields, filters, actions and metrics); the panel does the rest, with the components of guide 32.

It reuses what the app already has: repositories for data (guide 09), policies for who may do what (guide 15),
the `v` rules for validation (guide 07), jobs for slow actions (guide 11). There is no second model layer.

> Status (decision D21): **available** — setup, resources, fields (all but `file`, `dependsOn` and custom fields),
> relations (`belongsTo` with a searching combobox, `hasMany`), the list (search, filters, saved views, sort, pages),
> detail, create and edit forms with live validation, actions (bulk and per record, queued, audited), deletion, a
> global search, policies, dashboards and metrics, `admin:publish`, `make:admin-resource`, `make:crud --admin`.
> **Coming** (docs/implementation-plan.md § M17, after 0.25): file fields, `dependsOn`, custom fields.

## Setup

```bash
cslug add admin                 # bun add @cslug/admin @cslug/vue-components; its provider; the components theme
cslug make:admin-resource User  # app/admin/user-resource.ts, a field per column of app/tables/user-table.ts
```

```ts
// routes/web.ts
import { defineRoutes } from '@cslug/http'
import { auth, can } from '@cslug/auth'
import { admin } from '@cslug/admin'
import { UserResource } from '#app/admin/user-resource'
import { TeamResource } from '#app/admin/team-resource'
import { Overview } from '#app/admin/overview'

export default defineRoutes((r) => {
  admin(r, '/admin', {
    brand: 'Acme admin',
    resources: [UserResource, TeamResource],
    dashboards: [Overview],
    middleware: [auth(), can('admin.access')],
  })
})
```

`admin()` adds the panel's routes under `/admin` (named `admin.*`) with the middleware given: sign-in and a gate
(guide 15) are up to you. The first dashboard is the home page; every resource is in the sidebar.

## A resource

```ts
// app/admin/user-resource.ts
import { action, defineResource, field, filter, metric } from '@cslug/admin'
import { v } from '@cslug/validation'
import { UserRepository } from '#app/repositories/user-repository'
import { UserPolicy } from '#app/policies/user-policy'
import { SuspendUsersJob } from '#app/jobs/suspend-users-job'
import { TeamResource } from '#app/admin/team-resource'

export const UserResource = defineResource(UserRepository, {
  label: 'Users',
  icon: 'users',
  group: 'Accounts',
  title: (user) => user.name,
  search: ['name', 'email'],
  policy: UserPolicy,
  fields: [
    field.id(),
    field.text('name').sortable().rules(v.string().min(2).max(80)),
    field.email('email').sortable().unique(),
    field.select('role', { admin: 'Admin', member: 'Member' }).default('member'),
    field.belongsTo('teamId', TeamResource).nullable(),
    field.money('balance', { currency: 'EUR' }).readonly(),
    field.boolean('verified').readonly().hideFromForms(),
    field.datetime('createdAt').sortable().onlyOnIndex(),
  ],
  filters: [filter.select('role'), filter.boolean('verified'), filter.dateRange('createdAt')],
  actions: [
    action('suspend', { label: 'Suspend', confirm: 'Suspend the selected users?', variant: 'danger' })
      .queue(SuspendUsersJob),
  ],
  metrics: [metric.trend('New users', { column: 'createdAt', by: 'day', days: 30 })],
})
```

| Option | |
|---|---|
| `label`, `icon`, `group` | Sidebar entry (`group` puts resources under a heading) |
| `title(row)` | How a record is named in titles, breadcrumbs and `belongsTo` pickers |
| `search` | Columns the list's search box (and the top bar's search across resources) look in, case-insensitive (default: the fields marked `searchable()`) |
| `policy` | A `Policy` (guide 15): `viewAny`, `view`, `create`, `update`, `delete`, and one method per action. Without a policy, every user who passes the panel's middleware may do everything |
| `fields`, `filters`, `actions`, `metrics` | Below |
| `perPage`, `defaultSort` | List defaults (25, `-createdAt`) |

The routes are `admin.users.index`, `.show`, `.create`, `.store`, `.edit`, `.update`, `.destroy` and
`.action`: link to them with `route()`.

## Fields

A field is a column of the table. It controls how the value is shown (list, detail) and edited (forms), and its
rules validate the input: on the server, and live while typing (guide 07: the panel's forms validate with
`validate: 'both'`).

| Field | Shows / edits | Notes |
|---|---|---|
| `field.id()` | The id, linked to the detail page | Never edited |
| `field.text(col)`, `field.textarea(col)`, `field.email(col)`, `field.url(col)` | Text | `email` and `url` add their rule |
| `field.number(col)`, `field.money(col, { currency })` | Numbers; money in minor units (a bigint column), formatted in the locale | |
| `field.boolean(col)` | A check mark; a switch | |
| `field.select(col, options)` | A badge; a select | `options` as `{ value: label }` or a `oneOf` column's values |
| `field.date(col)`, `field.datetime(col)` | Formatted in the locale; native pickers | |
| `field.belongsTo(col, Resource)` | The related record's `title`, linked; a combobox searching it | The related resource must be in the panel; `() => Resource` when two resources refer to each other; the value must exist |
| `field.hasMany(Resource, { foreignKey, label? })` | The first ten related records on the detail page, linked, with the total | "All n" opens the related list when it has `filter.belongsTo(foreignKey)` |
| `field.json(col)`, `field.file(col, { disk })` | Pretty JSON; an upload to `@cslug/storage` | |
| `field.computed(label, (row) => value)` | A value of your own | List and detail only |

Every field takes:

- `.label('…')`, `.help('…')`, `.placeholder('…')`
- `.sortable()`, `.searchable()`
- `.rules(schema)` (a `v` schema for this field), `.nullable()`, `.default(value)`, `.unique()` (checked on the
  server, live too), `.readonly()`
- where it appears: `.onlyOnIndex()`, `.onlyOnDetail()`, `.hideFromIndex()`, `.hideFromForms()`,
  `.onlyOnCreate()`, `.onlyOnUpdate()`
- `.dependsOn(['role'], (values) => ({ hidden: values.role !== 'admin' }))`: shown, hidden or given options
  from other fields' values while the form is filled (answered by the live validation request)
- `.format((value, row) => string)` for the list and detail

Field rules make the resource's schema; the column types (guide 09) add theirs (`text().max(80)` → at most 80
characters). Writes go through the repository's `create()` and `update()`, so its hooks and events run.

## Filters

```ts
import { filter } from '@cslug/admin'
import { gte } from '@cslug/database'

filter.select('role')                                     // the field's options
filter.boolean('verified')
filter.dateRange('createdAt')
filter.custom('big', { label: 'Big spenders' }, (q) => q.where('balance', gte(100_000n)))
filter.belongsTo('teamId')                                // ?teamId=…: what a team's "All n" users link opens
```

Filters are a GET form beside the list: they are in the URL, so a filtered list can be bookmarked and shared
(`?role=admin`, `?verified=false`, `?createdAt_from=2027-01-01&createdAt_to=2027-01-31`, both days included).
`filter.select(col)` takes the options of the `field.select` of the same name; values outside them are ignored.
A filtered list saved under a name (`views: [{ name: 'Unverified', filters: { verified: false } }]`) appears as a
tab above the table.

## Actions

An action runs on the selected records (a bulk action) or on one record (its detail page):

```ts
import { action, field } from '@cslug/admin'
import { v } from '@cslug/validation'
import { SuspendUsersJob } from '#app/jobs/suspend-users-job'

action('verify', { label: 'Mark as verified' }).handle(async (users, { repo }) => {
  await repo.update(users.map((u) => u.id), { verified: true })
  return 'Verified.'                                      // shown as a toast
})

action('suspend', { label: 'Suspend', confirm: 'Suspend them?', variant: 'danger' })
  .fields([field.textarea('reason').rules(v.string().min(5))])   // asked in the confirm dialog
  .queue(SuspendUsersJob)                                 // dispatched with { ids, fields, by }
```

The policy's method with the action's name (`suspend(user, target)`) decides who may run it, record by record.
With `@cslug/security`, each run is written to the audit log.

## Dashboards and metrics

```ts
// app/admin/overview.ts
import { dashboard, metric } from '@cslug/admin'
import { OrderRepository } from '#app/repositories/order-repository'
import { UserRepository } from '#app/repositories/user-repository'

export const Overview = dashboard('Overview', [
  metric.value('Revenue', OrderRepository, { sum: 'total', range: '30d', compare: true, format: 'money' }),
  metric.value('Users', UserRepository, { count: true }),
  metric.trend('Orders', OrderRepository, { column: 'createdAt', by: 'day', days: 30 }),
  metric.partition('Plans', UserRepository, { column: 'plan' }),
  metric.table('Latest orders', OrderRepository, { columns: ['id', 'total', 'createdAt'], limit: 5 }),
])
```

| Metric | Shows |
|---|---|
| `value` | A number or an amount (`count`, `sum`, `avg`), compared with the previous period when `compare` |
| `trend` | A line or bar chart per day, week or month |
| `partition` | A donut of a column's values |
| `table` | A few rows |
| `metric.custom(label, async (ctx) => ({ kind: 'value', value: 42, trend: null }))` | Your own query: return a `value`, `trend`, `partition` or `table` result |

Options: `count: true`, `sum: col` or `avg: col`; `where: (t) => sql\`…\`` narrows the rows; `format: 'money'` with
`currency`; `value` takes `range` (`'7d'`, `'12w'`, `'6m'`) on `column` (default `createdAt`) and `compare`; `trend`
takes `by` (`day`, `week`, `month`), `days` and `chart: 'bar'`; `partition` takes `limit` (the rest is "Other") and
`labels`. On a resource (`metrics: [...]`), leave out the repository: the resource's is used.

Metrics render on the server as stat cards and SVG charts: no script. A resource's `metrics` appear above its list;
the dashboards are in the sidebar, the first one at the panel's root.

## Look and feel

The panel uses `@cslug/vue-components`: change its look with the theme tokens (guide 32). For more,

```bash
cslug admin:publish            # copies the panel's pages into resources/views/admin/ (yours from then on)
```

The pages are `index`, `show`, `form`, `search` and `dashboard`. The panel uses your copy when there is one; the parts
they import (the layout, the form, the metric cards) stay in the package (`@cslug/admin/components/…`), so they keep
getting fixes. `--force` replaces copies you already have.

Coming: a field of your own as a component and a definition: `field.custom(col, { index: MyCell, form: MyInput })`, where
`MyInput` is a `.vue` component taking the value and the `Field` context (guide 32).

## Testing

```ts
import { test } from 'bun:test'
import { testApp } from '@cslug/testing'
import { UserFactory } from '#database/factories/user-factory'

const t = testApp()

test('an admin edits a user; a member cannot see the panel', async () => {
  const admin = await UserFactory.create({ role: 'admin' })
  const ada = await UserFactory.create({ name: 'Ada' })
  await t.get('/admin/users').actingAs(admin).assertOk().assertSee('Ada')
  await t.put(`/admin/users/${ada.id}`).actingAs(admin).form({ name: 'Ada L.' }).assertRedirect()
  await t.assertDatabaseHas('users', { id: ada.id, name: 'Ada L.' })
  await t.get('/admin').actingAs(await UserFactory.create({ role: 'member' })).assertForbidden()
})
```

## Reference

```ts
import { admin, defineResource, field, filter, action, metric, dashboard, type Resource } from '@cslug/admin'
```

| | |
|---|---|
| `admin(r, prefix, { resources, dashboards?, middleware?, brand? })` | The panel's routes |
| `defineResource(Repository, options)` | A resource |
| `field.*`, `filter.*`, `action(name, options)`, `metric.*`, `dashboard(title, metrics)` | Above |
| `cslug add admin`, `make:admin-resource <Name>`, `admin:publish`, `make:crud <Name> --admin` | CLI |

Package docs: `packages/admin/docs`. Decision: D21 in `docs/decisions.md`.
