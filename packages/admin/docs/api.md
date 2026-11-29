# @cslug/admin: API

```ts
import { admin, defineResource, field, allowed, formSchema, formValue, toRow, humanize, Field,
  type Resource, type ResourceOptions, type AdminOptions, type FieldSpec, type FieldType, type Ability } from '@cslug/admin'
import { AdminProvider, MakeAdminResourceCommand, resourceSource } from '@cslug/admin/provider'
```

| | |
|---|---|
| `admin(r, prefix, { resources, brand?, middleware? })` | The panel's routes (docs/README.md) |
| `defineResource(Repository, options)` | `slug`, `label`, `singular`, `icon`, `group`, `title(row)`, `search`, `policy`, `fields`, `perPage`, `defaultSort` |
| `field.id(name?)`, `.text`, `.textarea`, `.email`, `.url`, `.number`, `.money(name, { currency })`, `.boolean`, `.select(name, { value: label } \| values)`, `.date`, `.datetime`, `.json`, `.computed(label, fn)` | Field builders |
| `Field` modifiers | `.label()`, `.help()`, `.placeholder()`, `.sortable()`, `.searchable()`, `.rules(schema)`, `.nullable()`, `.default(value)`, `.unique()`, `.readonly()`, `.onlyOnIndex()`, `.onlyOnDetail()`, `.onlyOnForms()`, `.onlyOnCreate()`, `.onlyOnUpdate()`, `.hideFromIndex()`, `.hideFromDetail()`, `.hideFromForms()`, `.format(fn)` |
| `allowed(ctx, resource, ability, row?)` | The panel's authorization check |
| `formSchema(ctx, resource, mode)`, `toRow(resource, mode, input)`, `formValue(field, value)` | Validation, writing, and form values |
| `AdminProvider` | Registers `cslug make:admin-resource <Name> [--force]` (`resourceSource(name, table?)`) |
