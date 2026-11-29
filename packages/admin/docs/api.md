# @cslug/admin: API

```ts
import { admin, defineResource, field, filter, action, Filter, Action, allowed, formSchema, formValue, toRow, humanize, Field,
  type Resource, type ResourceOptions, type AdminOptions, type FieldSpec, type FieldType, type FilterSpec,
  type ActionSpec, type ActionContext, type Ability } from '@cslug/admin'
import { AdminProvider, MakeAdminResourceCommand, resourceSource } from '@cslug/admin/provider'
```

| | |
|---|---|
| `admin(r, prefix, { resources, dashboards?, brand?, middleware? })` | The panel's routes (docs/README.md) |
| `defineResource(Repository, options)` | `slug`, `label`, `singular`, `icon`, `group`, `title(row)`, `search`, `policy`, `fields`, `filters`, `views`, `actions`, `metrics`, `perPage`, `defaultSort` |
| `filter.select(col, options?)`, `filter.boolean(col)`, `filter.belongsTo(col)` (any id; hidden until set), `filter.dateRange(col)` (`?<col>_from`, `?<col>_to`), `filter.custom(key, { label?, options? }, (query, value) => query)`; `.label(text)` | List filters |
| `action(name, { label?, confirm?, variant? })` · `.fields([field…])` · `.handle((rows, { repo, input, ctx }) => message?)` · `.queue(Job)` (dispatched with `{ ids, fields, by }`) | Actions; the policy's method of the action's name decides per record; audited with @cslug/security |
| `field.id(name?)`, `.text`, `.textarea`, `.email`, `.url`, `.number`, `.money(name, { currency })`, `.boolean`, `.select(name, { value: label } \| values)`, `.date`, `.datetime`, `.json`, `.belongsTo(col, Resource \| () => Resource)`, `.hasMany(Resource \| () => Resource, { foreignKey, label? })`, `.computed(label, fn)` | Field builders |
| `Field` modifiers | `.label()`, `.help()`, `.placeholder()`, `.sortable()`, `.searchable()`, `.rules(schema)`, `.nullable()`, `.default(value)`, `.unique()`, `.readonly()`, `.onlyOnIndex()`, `.onlyOnDetail()`, `.onlyOnForms()`, `.onlyOnCreate()`, `.onlyOnUpdate()`, `.hideFromIndex()`, `.hideFromDetail()`, `.hideFromForms()`, `.format(fn)` |
| `metric.value(label, Repo?, { count \| sum \| avg, where?, range?, column?, compare?, format?, currency? })`, `metric.trend(label, Repo?, { …, column?, by?, days?, chart? })`, `metric.partition(label, Repo?, { …, column, limit?, labels? })`, `metric.table(label, Repo?, { columns, limit?, orderBy? })`, `metric.custom(label, (ctx) => result)` | Metrics; `Metric#run(ctx, fallbackRepo?)` returns a `MetricResult` |
| `dashboard(title, metrics, { slug? })` | A dashboard: `/<prefix>/dashboards/<slug>`; the first is the home page |
| `displayValue(field, value)` | A field's value as text (for published pages) |
| `allowed(ctx, resource, ability, row?)` | The panel's authorization check |
| `formSchema(ctx, resource, mode)`, `toRow(resource, mode, input)`, `formValue(field, value)` | Validation, writing, and form values |
| `AdminProvider` | Registers `cslug make:admin-resource <Name> [--force]` (`resourceSource(name, table?)`) and `cslug admin:publish [--force]` (`publishedView(file)`) |
| `@cslug/admin/components/*.vue` | The parts published pages import: `admin-layout`, `resource-form`, `action-button`, `metric-card` |
