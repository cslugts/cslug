/**
 * The fields of a resource: what a column shows in the list and on the detail page, and how it is edited and
 * validated in the forms. `field.text('name').sortable().rules(v.string().min(2))`.
 */
import { type Schema, v } from '@cslug/validation'

export type FieldType =
  | 'id'
  | 'text'
  | 'textarea'
  | 'email'
  | 'url'
  | 'number'
  | 'money'
  | 'boolean'
  | 'select'
  | 'date'
  | 'datetime'
  | 'json'
  | 'computed'
  | 'belongsTo'
  | 'hasMany'

/** Where a field appears. */
export type Place = 'index' | 'detail' | 'create' | 'update'

const ALL: Place[] = ['index', 'detail', 'create', 'update']

/** What a view needs to show or edit a field (plain data: it reaches islands). */
export type FieldSpec = {
  name: string
  type: FieldType
  label: string
  help?: string
  placeholder?: string
  sortable: boolean
  readonly: boolean
  required: boolean
  options?: { value: string; label: string }[]
  currency?: string
  /** `belongsTo`: the related resource's slug and where its choices come from (`?q=`). */
  related?: { slug: string; label: string; options: string }
}

/** `createdAt` → `Created at`. */
export const humanize = (key: string) => {
  const words = key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export class Field<R = Record<string, unknown>> {
  title: string
  helpText?: string
  placeholderText?: string
  isSortable = false
  isSearchable = false
  isReadonly = false
  isNullable = false
  isUnique = false
  defaultValue: unknown
  schema?: Schema
  places = new Set<Place>(ALL)
  formatter?: (value: unknown, row: R) => string
  compute?: (row: R) => unknown

  constructor(
    readonly name: string,
    readonly type: FieldType,
    readonly extra: {
      options?: Record<string, string>
      currency?: string
      /** The related resource (`belongsTo`, `hasMany`), or a function returning it (resources that refer to each other). */
      related?: unknown
      /** `hasMany`: the column of the related table that holds this record's id. */
      foreignKey?: string
    } = {},
  ) {
    this.title = name === 'id' ? 'ID' : humanize(name)
    if (type === 'id' || type === 'computed') {
      this.isReadonly = true
      this.places = new Set(['index', 'detail'])
    }
    if (type === 'hasMany') {
      this.isReadonly = true
      this.places = new Set(['detail'])
    }
    // `teamId` → `Team`
    if (type === 'belongsTo') this.title = humanize(name.replace(/_?[iI]d$/, ''))
  }

  /** The column header and the form label (default: the name in words). */
  label(text: string): this {
    this.title = text
    return this
  }
  /** A sentence under the control. */
  help(text: string): this {
    this.helpText = text
    return this
  }
  placeholder(text: string): this {
    this.placeholderText = text
    return this
  }
  sortable(): this {
    this.isSortable = true
    return this
  }
  /** The list's search box looks in this column. */
  searchable(): this {
    this.isSearchable = true
    return this
  }
  /** Replace the type's validation with this schema (`v.string().min(2)`). */
  rules(schema: Schema): this {
    this.schema = schema
    return this
  }
  nullable(): this {
    this.isNullable = true
    return this
  }
  default(value: unknown): this {
    this.defaultValue = value
    return this
  }
  /** No other row may have the same value (checked on the server, and live). */
  unique(): this {
    this.isUnique = true
    return this
  }
  /** Shown, never edited. */
  readonly(): this {
    this.isReadonly = true
    this.places.delete('create')
    this.places.delete('update')
    return this
  }
  onlyOnIndex(): this {
    this.places = new Set(['index'])
    return this
  }
  onlyOnDetail(): this {
    this.places = new Set(['detail'])
    return this
  }
  onlyOnForms(): this {
    this.places = new Set(['create', 'update'])
    return this
  }
  onlyOnCreate(): this {
    this.places = new Set(['create'])
    return this
  }
  onlyOnUpdate(): this {
    this.places = new Set(['update'])
    return this
  }
  hideFromIndex(): this {
    this.places.delete('index')
    return this
  }
  hideFromDetail(): this {
    this.places.delete('detail')
    return this
  }
  hideFromForms(): this {
    this.places.delete('create')
    this.places.delete('update')
    return this
  }
  /** How the value is written in the list and on the detail page. */
  format(fn: (value: unknown, row: R) => string): this {
    this.formatter = fn
    return this
  }

  shownOn(place: Place): boolean {
    return this.places.has(place)
  }

  /** Is the field editable in this form? */
  editable(place: 'create' | 'update'): boolean {
    return this.places.has(place) && !this.isReadonly
  }

  /** The value of the field in a row (a computed field calls its function). */
  valueOf(row: R): unknown {
    return this.compute ? this.compute(row) : (row as Record<string, unknown>)[this.name]
  }

  get required(): boolean {
    return !this.isNullable && this.defaultValue === undefined && this.type !== 'boolean'
  }

  /** The validation of this field's form input (strings from a form are coerced to the type). */
  inputSchema(): Schema {
    let s: Schema = this.schema ?? this.baseSchema()
    if (this.type === 'boolean') return (s as ReturnType<typeof v.boolean>).default(false)
    if (this.defaultValue !== undefined) s = (s as ReturnType<typeof v.string>).default(this.defaultValue as never)
    else if (this.isNullable) s = (s as ReturnType<typeof v.string>).optional()
    return s
  }

  private baseSchema(): Schema {
    switch (this.type) {
      case 'email':
        return v.email()
      case 'url':
        return v.url()
      case 'number':
        return v.coerce.number()
      case 'money':
        return v.coerce.int()
      case 'boolean':
        return v.coerce.boolean()
      case 'select':
        return v.enum(Object.keys(this.extra.options ?? {}) as [string, ...string[]])
      case 'date':
        return v.date()
      case 'datetime':
        return v.coerce.date()
      case 'json':
        return v.string()
      case 'belongsTo':
        return v.coerce.string()
      default:
        return v.string().trim()
    }
  }

  /** What views get. */
  spec(): FieldSpec {
    return {
      name: this.name,
      type: this.type,
      label: this.title,
      help: this.helpText,
      placeholder: this.placeholderText,
      sortable: this.isSortable,
      readonly: this.isReadonly,
      required: this.required,
      options: this.extra.options
        ? Object.entries(this.extra.options).map(([value, label]) => ({ value, label }))
        : undefined,
      currency: this.extra.currency,
    }
  }
}

/** The field builders. */
export const field = {
  /** The primary key, linked to the detail page. Never edited. */
  id: (name = 'id') => new Field(name, 'id'),
  text: (name: string) => new Field(name, 'text'),
  textarea: (name: string) => new Field(name, 'textarea'),
  email: (name: string) => new Field(name, 'email'),
  url: (name: string) => new Field(name, 'url'),
  number: (name: string) => new Field(name, 'number'),
  /** Minor units (a bigint column), in `currency`. */
  money: (name: string, options: { currency: string }) => new Field(name, 'money', { currency: options.currency }),
  boolean: (name: string) => new Field(name, 'boolean'),
  /** `{ value: label }`, or a list of values (shown as they are). */
  select: (name: string, options: Record<string, string> | readonly string[]) =>
    new Field(name, 'select', {
      options: Array.isArray(options)
        ? Object.fromEntries(options.map((o) => [o, humanize(o)]))
        : (options as Record<string, string>),
    }),
  date: (name: string) => new Field(name, 'date'),
  datetime: (name: string) => new Field(name, 'datetime'),
  /** JSON, pretty-printed; edited as text. */
  json: (name: string) => new Field(name, 'json'),
  /**
   * The record of another resource this column points to (`teamId` → a team): its title, linked, in the list and on
   * the page; a combobox searching it in the forms. That resource must be in the same panel. Give a function
   * (`() => TeamResource`) when resources refer to each other.
   */
  belongsTo: (column: string, related: unknown) => new Field(column, 'belongsTo', { related }),
  /** The records of another resource that point to this one (`foreignKey`), listed on the record's page. */
  hasMany: (related: unknown, options: { foreignKey: string; label?: string }) => {
    const f = new Field(`has_${options.foreignKey}`, 'hasMany', { related, foreignKey: options.foreignKey })
    if (options.label) f.title = options.label
    return f
  },
  /** A value of your own, for the list and the detail page. */
  computed: <R = Record<string, unknown>>(label: string, fn: (row: R) => unknown) => {
    const f = new Field<R>(label.replace(/\W+/g, '_').toLowerCase(), 'computed')
    f.title = label
    f.compute = fn
    return f
  },
}
