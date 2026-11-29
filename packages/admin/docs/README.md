# @cslug/admin

`cslug add admin` installs it with `@cslug/vue-components`, lists `AdminProvider` (from `@cslug/admin/provider`: the
`make:admin-resource` command) and imports the components' theme in `resources/client.ts`.

## How a request goes

`admin(r, prefix, options)` registers, inside a group with the panel's `middleware` and the name prefix `admin`,
for each resource (`slug` from the repository's name, `UserRepository` → `users`):

| Route | Name | Ability |
|---|---|---|
| `GET /` | `admin.home` | redirects to the first resource the user may list |
| `GET /<slug>` | `admin.<slug>.index` | `viewAny` (and `view`, `update`, `delete` per row for its actions) |
| `GET /<slug>/create` | `admin.<slug>.create` | `create` |
| `POST /<slug>` | `admin.<slug>.store` | `create` (a request handler) |
| `GET /<slug>/:id` | `admin.<slug>.show` | `view` |
| `GET /<slug>/:id/edit` | `admin.<slug>.edit` | `update` |
| `PUT /<slug>/:id` | `admin.<slug>.update` | `update` (a request handler) |
| `DELETE /<slug>/:id` | `admin.<slug>.destroy` | `delete` |
| `GET /<slug>/options?q=` | `admin.<slug>.options` | `viewAny`: `[{ value, label }]` for a `belongsTo` combobox |
| `POST /<slug>/actions/:action` | `admin.<slug>.action` | the action's name, per record |
| `GET /search` | `admin.search` | `viewAny` of each resource searched |

**Authorization** (`allowed()`): no policy → allowed; else the policy's method through `ctx.auth.can()`, which runs
`before()` first; a policy without the method refuses unless `before()` decided; guests are refused.

**Store and update are request handlers** (D20): `authorize()` asks the policy, `validate()` builds the form's
schema (`formSchema()`: each editable field's `inputSchema()`, plus a `refineAsync` per `unique()` field that ignores
the record being edited), and `handle()` writes through the repository (`toRow()`: money as bigint, JSON parsed,
cleared nullable fields as `null`). Live validation needs nothing more: a validate-only request reaches the same
handler.

**The list** runs `tableQuery()` (`@cslug/vue-components/server`) with the searchable and sortable fields, the
resource's `defaultSort` (else `-createdAt` when the table has it) and `perPage`. Display values go through each
field's `format()`, else `displayValue()` (money in its currency, dates in the locale, select labels, Yes/No).

**The forms** are the island `ResourceForm` (`src/components/resource-form.vue`, declared in package.json's
`cslug.components`; the package's views are in `cslug.views`, so `cslug build` finds it). It uses `useForm` with
`validate: 'server'`. Before it hydrates it posts like a plain form (CSRF and `_method`); after a failed plain post
the page passes the old input and errors to it.

## Filters, views, actions

Filters narrow the list through `tableQuery()`'s `scope`; their controls go in `DataTable`'s `#filters` slot, so
they share the toolbar's GET form (`filterKeys` lets "Reset" clear them). Saved views are links with their query.

An action posts `ids[]` (the checked rows: the checkboxes and the buttons join `DataTable`'s empty bulk form with
`form="…"`, so a confirm dialog's own `<form method="dialog">` is not nested) and its fields. The route validates the
fields, loads the records, keeps those the policy allows (its method of the action's name; none → 403), then runs
`handle()` or dispatches the job, records an audit entry per record when `@cslug/security`'s `Audit` is bound and has
a store, and goes back with a toast.

The global search runs `tableQuery()` with `q` and 5 rows on each resource the user may list that has search
columns.

## Relations

`belongsTo` titles are loaded in one query per field for the rows of a page (`withRelations`: `row['<field>__label']`,
`row['<field>__href']`). In the forms the field is a `Combobox` searching `admin.<related>.options` (the related
resource's search columns, 20 rows), showing the current value's label; its value must exist (`refineAsync`).
`hasMany` lists the first ten related records on the record page with the total; "All n" links to the related list
with `?<foreignKey>=<id>` when that resource has `filter.belongsTo(foreignKey)`.

## Dashboards and metrics

A metric is a label and a `compute(ctx, repo, db)` returning plain data (`MetricResult`: `value`, `trend`,
`partition`, `table`), so a dashboard is one `Promise.all` and a server-rendered view (`MetricCard`: `StatCard`,
`LineChart`/`BarChart`, `DonutChart`, a table). The queries are aggregates with `sql` (tables and columns quoted,
values bound); a `trend` fills empty buckets with 0. `value` with `compare` returns the change in percent from the
previous period of the same length, or null when that period is 0.

## Published pages

`page(ctx, name)` imports `resources/views/admin/<name>.vue` when the app has one (`admin:publish` writes them with
their `../components`, `../display`… imports rewritten to `@cslug/admin`), else the package's view.
