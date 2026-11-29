import { join } from 'node:path'
import type { Application } from '@cslug/core'
import type { FlagValue } from './define'

export const FLAGS_MIGRATIONS = join(import.meta.dir, '../migrations')

/** Where resolved values are kept: `(name, scope) → value`. `'*'` is the "everyone" override of a flag. */
export abstract class FlagStore {
  /** The stored values of these flags for these scopes (only those that exist). */
  abstract get(names: string[], scopes: string[]): Promise<Map<string, FlagValue>>
  /** Store unless a value is there (two first resolutions at once keep one); the stored value. */
  abstract add(name: string, scope: string, value: FlagValue): Promise<FlagValue>
  abstract set(name: string, scope: string, value: FlagValue): Promise<void>
  /** Set every stored scope of a flag (and its `'*'` override). */
  abstract setAll(name: string, value: FlagValue): Promise<void>
  abstract forget(name: string, scope: string): Promise<void>
  /** Delete every stored value of a flag; how many. */
  abstract purge(name: string): Promise<number>
}

export const storeKey = (name: string, scope: string) => `${name}\u0000${scope}`

/** In this process (tests, no database): lost on restart. */
export class MemoryFlagStore extends FlagStore {
  readonly values = new Map<string, FlagValue>()

  async get(names: string[], scopes: string[]) {
    const out = new Map<string, FlagValue>()
    for (const n of names)
      for (const s of scopes) {
        const k = storeKey(n, s)
        if (this.values.has(k)) out.set(k, this.values.get(k) as FlagValue)
      }
    return out
  }
  async add(name: string, scope: string, value: FlagValue) {
    const k = storeKey(name, scope)
    if (!this.values.has(k)) this.values.set(k, structuredClone(value))
    return this.values.get(k) as FlagValue
  }
  async set(name: string, scope: string, value: FlagValue) {
    this.values.set(storeKey(name, scope), structuredClone(value))
  }
  async setAll(name: string, value: FlagValue) {
    for (const k of this.values.keys()) if (k.startsWith(`${name}\u0000`)) this.values.set(k, structuredClone(value))
    this.values.set(storeKey(name, '*'), structuredClone(value))
  }
  async forget(name: string, scope: string) {
    this.values.delete(storeKey(name, scope))
  }
  async purge(name: string) {
    let n = 0
    for (const k of [...this.values.keys()])
      if (k.startsWith(`${name}\u0000`)) {
        this.values.delete(k)
        n++
      }
    return n
  }
}

/** `cslug_flags` through @cslug/database, or undefined when it is not installed (its migration added when it is). */
export async function databaseFlagStore(app: Application): Promise<FlagStore | undefined> {
  const db = await import('@cslug/database').catch(() => undefined)
  if (!db || !app.has(db.Database)) return undefined
  db.addMigrations(FLAGS_MIGRATIONS)
  const { sql } = db
  const database = () => app.resolve(db.Database)
  type Row = { name: string; scope: string; value: FlagValue }
  return new (class extends FlagStore {
    async get(names: string[], scopes: string[]) {
      const out = new Map<string, FlagValue>()
      if (!names.length || !scopes.length) return out
      const rows = await database().many<Row>(sql`select name, scope, value from cslug_flags
        where name in (${sql.join(names)}) and scope in (${sql.join(scopes)})`)
      for (const r of rows) out.set(storeKey(r.name, r.scope), r.value)
      return out
    }
    async add(name: string, scope: string, value: FlagValue) {
      await database().exec(sql`insert into cslug_flags (name, scope, value) values (${name}, ${scope}, ${sql.json(value)})
        on conflict (name, scope) do nothing`)
      const row = await database().one<Row>(
        sql`select value from cslug_flags where name = ${name} and scope = ${scope}`,
      )
      return row.value
    }
    async set(name: string, scope: string, value: FlagValue) {
      await database().exec(sql`insert into cslug_flags (name, scope, value) values (${name}, ${scope}, ${sql.json(value)})
        on conflict (name, scope) do update set value = excluded.value, updated_at = now()`)
    }
    async setAll(name: string, value: FlagValue) {
      await database().transaction(async () => {
        await database().exec(
          sql`update cslug_flags set value = ${sql.json(value)}, updated_at = now() where name = ${name}`,
        )
        await this.set(name, '*', value)
      })
    }
    async forget(name: string, scope: string) {
      await database().exec(sql`delete from cslug_flags where name = ${name} and scope = ${scope}`)
    }
    async purge(name: string) {
      return database().exec(sql`delete from cslug_flags where name = ${name}`)
    }
  })()
}
