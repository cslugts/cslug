import { afterAll, describe, expect, test } from 'bun:test'
import { Application, Logger } from '@cslug/core'
import { Database, DatabaseProvider, Migrator, sql } from '@cslug/database'
import { SQL } from 'bun'
import { defineFlag, Flags, FlagsProvider } from '../src'

const url = process.env.DATABASE_URL
const name = `cslug_flags_${process.pid}_${Math.random().toString(36).slice(2, 8)}`
const admin = url ? new SQL(Object.assign(new URL(url), { pathname: '/postgres' }).toString(), { max: 1 }) : undefined

let n = 0
const Coin = defineFlag('db-coin', () => Math.random() < 0.5) // a different answer each time it runs
const Plan = defineFlag('db-plan', (user: { id: string } | null) => (user?.id === 'pro' ? 'pro' : 'free'))
const Counted = defineFlag('db-counted', () => {
  n++
  return true
})

const apps: Application[] = []
async function dbApp() {
  const app = new Application({
    root: '/nonexistent-flags-db',
    configs: {
      app: { env: 'test' },
      database: { url: Object.assign(new URL(url as string), { pathname: `/${name}` }).toString() },
    },
  })
  app.useProviders([DatabaseProvider, FlagsProvider])
  app.singleton(Logger, () => Logger.null())
  await app.start()
  apps.push(app)
  return app
}
const request = (app: Application) => app.createScope().resolve(Flags)

afterAll(async () => {
  for (const a of apps) await a.shutdown()
  if (admin) {
    await admin.unsafe(`drop database if exists "${name}" with (force)`)
    await admin.close()
  }
})

describe.skipIf(!url)('the cslug_flags table', () => {
  test('the migration; a stored value survives a new app; concurrent first resolutions keep one value', async () => {
    await (admin as SQL).unsafe(`create database "${name}"`)
    const app = await dbApp()
    await new Migrator(app.resolve(Database)).migrate()
    const firsts = await Promise.all(Array.from({ length: 12 }, () => request(app).value(Coin, { id: 'u1' })))
    expect(new Set(firsts).size).toBe(1) // everyone agrees on the stored answer
    const rows = await app
      .resolve(Database)
      .many<{ scope: string }>(sql`select scope from cslug_flags where name = 'db-coin'`)
    expect(rows).toEqual([{ scope: 'user:u1' }])

    const again = await dbApp()
    expect(await request(again).value(Coin, { id: 'u1' })).toBe(firsts[0] as boolean)
  })

  test('load() reads many scopes in one query; everyone and purge', async () => {
    const app = await dbApp()
    const users = Array.from({ length: 20 }, (_, i) => ({ id: `user${i}` }))
    for (const u of users.slice(0, 10)) await request(app).value(Plan, u)
    // count the store's reads
    const db = app.resolve(Database)
    const many = db.many.bind(db)
    let queries = 0
    db.many = ((...args: Parameters<typeof many>) => {
      queries++
      return many(...args)
    }) as typeof db.many
    const flags = request(app)
    await flags.load([Plan], users.slice(0, 10))
    for (const u of users.slice(0, 10)) expect(await flags.value(Plan, u)).toBe('free')
    expect(queries).toBe(1)
    db.many = many

    await flags.activateForEveryone(Plan, 'pro')
    expect(await request(app).value(Plan, users[3])).toBe('pro') // a stored row, updated
    n = 0
    expect(await request(app).value(Plan, { id: 'never-seen' })).toBe('pro') // the '*' override
    expect(await request(app).purge(Plan)).toBe(11) // 10 rows and '*'
    expect(await request(app).value(Plan, users[3])).toBe('free') // resolves again
    expect(await request(app).active(Counted)).toBe(true)
    expect(n).toBe(1)
  })
})
