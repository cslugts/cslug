import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { arg, Command, flag } from '@cslug/core'

type ColumnLike = {
  def: { kind: string; nullable: boolean; primary?: boolean; oneOf?: readonly string[]; encrypted?: boolean }
}
type TableLike = { name: string; columns: Record<string, ColumnLike> }

const kebab = (s: string) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase()
const pascal = (s: string) => kebab(s).replace(/(^|-)(\w)/g, (_m, _d, c: string) => c.toUpperCase())

const HIDDEN = /password|secret|token|hash|recovery/i
const MONEY = /amount|price|total|balance|cost|fee/i

/** The `field.*` line for a column. */
function fieldFor(name: string, column: ColumnLike): string | null {
  const d = column.def
  if (HIDDEN.test(name) || d.encrypted || name === 'deletedAt') return null
  if (d.primary) return `field.id('${name}')`
  let f: string
  switch (d.kind) {
    case 'boolean':
      f = `field.boolean('${name}')`
      break
    case 'integer':
    case 'numeric':
      f = `field.number('${name}')`
      break
    case 'bigint':
      f = MONEY.test(name) ? `field.money('${name}', { currency: 'USD' })` : `field.number('${name}')`
      break
    case 'date':
      f = `field.date('${name}')`
      break
    case 'timestamp':
      f = `field.datetime('${name}').sortable()`
      if (name === 'createdAt' || name === 'updatedAt') f += '.readonly()'
      break
    case 'jsonb':
      f = `field.json('${name}').hideFromIndex()`
      break
    default:
      if (d.oneOf?.length) f = `field.select('${name}', [${d.oneOf.map((o) => `'${o}'`).join(', ')}])`
      else if (/email/i.test(name)) f = `field.email('${name}').sortable().searchable()`
      else if (/^(name|title|label|subject)$/i.test(name)) f = `field.text('${name}').sortable().searchable()`
      else if (/body|description|notes?|content|bio/i.test(name)) f = `field.textarea('${name}').hideFromIndex()`
      else f = `field.text('${name}')`
  }
  if (d.nullable && d.kind !== 'boolean') f += '.nullable()'
  // a reference to another table: suggest the relation (its resource has to exist)
  if (d.kind === 'uuid' && /Id$/.test(name))
    f += `, // or field.belongsTo('${name}', () => ${name.replace(/Id$/, '').replace(/^\w/, (c) => c.toUpperCase())}Resource)`
  return f
}

/** The resource file for `name`, from its table when one is given. */
export function resourceSource(name: string, table?: TableLike): string {
  const k = kebab(name)
  const P = pascal(name)
  const fields = table
    ? Object.entries(table.columns)
        .map(([col, c]) => fieldFor(col, c))
        .filter((f): f is string => !!f)
    : ['field.id()', "field.text('name').sortable().searchable()"]
  const title =
    table && 'name' in table.columns
      ? `\n  title: (row) => row.name,`
      : table && 'title' in table.columns
        ? `\n  title: (row) => row.title,`
        : ''
  // (built from parts so the package-graph check does not read these lines as this file's imports)
  const im = 'import'
  return `${im} { defineResource, field } from '@cslug/admin'
${im} { ${P}Repository } from '#app/repositories/${k}-repository'

/** ${P}s in the admin panel (guide 33). List it in admin(r, '/admin', { resources: [...] }) in routes/web.ts. */
export const ${P}Resource = defineResource(${P}Repository, {${title}
  fields: [
${fields.map((f) => `    ${f.includes(', //') ? f : `${f},`}`).join('\n')}
  ],
})
`
}

/** `cslug make:admin-resource User`: app/admin/user-resource.ts, with a field per column of app/tables/user-table.ts. */
export class MakeAdminResourceCommand extends Command {
  static signature = 'make:admin-resource'
  static description = 'Create an admin resource from a table (app/admin/<name>-resource.ts)'
  static boot = false
  static args = { name: arg.string().describe('Singular, e.g. User or TripRequest'), force: flag.boolean() }

  async handle({ name, force }: Command.Args<typeof MakeAdminResourceCommand>) {
    const root = this.app.rootDir
    const k = kebab(name)
    const target = join(root, 'app/admin', `${k}-resource.ts`)
    if (existsSync(target) && !force) {
      this.warn(`${relative(root, target)} exists (use --force to overwrite)`)
      return 1
    }
    const tableFile = join(root, 'app/tables', `${k}-table.ts`)
    let table: TableLike | undefined
    if (existsSync(tableFile)) {
      const mod = (await import(tableFile)) as Record<string, unknown>
      table = Object.values(mod).find(
        (v): v is TableLike => !!v && typeof v === 'object' && 'columns' in v && 'name' in v,
      )
    } else this.warn(`no ${relative(root, tableFile)}: write the fields yourself`)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, resourceSource(name, table))
    this.success(`created ${relative(root, target)}`)
    return 0
  }
}

const VIEWS = join(import.meta.dir, 'views')
const PACKAGE = '@cslug/admin'

/** A view as `admin:publish` copies it: its imports point at the package. */
export function publishedView(file: string): string {
  return readFileSync(join(VIEWS, file), 'utf8')
    .replace(/from '\.\.\/components\/([\w-]+\.vue)'/g, `from '${PACKAGE}/components/$1'`)
    .replace(/from '\.\.\/(display|field|actions|filters|metrics)'/g, `from '${PACKAGE}'`)
}

/**
 * `cslug admin:publish`: copies the panel's pages (list, record, form, search, dashboard) to resources/views/admin/,
 * where they are yours; the panel uses a copy when there is one. Its parts (layout, form, metric cards) stay in the
 * package. Existing copies are kept unless --force.
 */
export class AdminPublishCommand extends Command {
  static signature = 'admin:publish'
  static description = "Copy the admin panel's pages to resources/views/admin/ to change them"
  static boot = false
  static args = { force: flag.boolean().describe('Overwrite copies you already have') }

  handle({ force }: Command.Args<typeof AdminPublishCommand>) {
    const dir = join(this.app.rootDir, 'resources/views/admin')
    mkdirSync(dir, { recursive: true })
    for (const file of readdirSync(VIEWS)
      .filter((f) => f.endsWith('.vue'))
      .sort()) {
      const target = join(dir, file)
      const rel = relative(this.app.rootDir, target)
      if (existsSync(target) && !force) {
        this.warn(`${rel} exists (--force to replace it)`)
        continue
      }
      writeFileSync(target, publishedView(file))
      this.success(`created ${rel}`)
    }
    return 0
  }
}
