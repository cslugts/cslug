import { afterEach, describe, expect, test } from 'bun:test'
import { Application, EventBus, Instrumentation, Logger } from '@cslug/core'
import { HttpKernel, HttpProvider, type MiddlewareFn, Router } from '@cslug/http'
import {
  defineFlag,
  FlagResolved,
  Flags,
  FlagsProvider,
  FlagUpdated,
  flag,
  installFlagsFake,
  MemoryFlagStore,
  percentage,
  scopeKey,
  variant,
} from '../src'

let calls = 0
const Beta = defineFlag('test-beta', (user: { id: string } | null) => {
  calls++
  return user?.id === 'ada'
})
const Color = defineFlag('test-color', (user) => variant(user, { blue: 50, green: 50 }))
const Limit = defineFlag('test-limit', (user: { plan?: string } | null) => (user?.plan === 'pro' ? 10_000 : 100))
const Kill = defineFlag('test-kill', () => false, { scope: 'global' })
const Rollout = defineFlag('test-rollout', (user) => percentage(user, 30))

const apps: Application[] = []
afterEach(async () => {
  for (const a of apps.splice(0)) await a.shutdown()
})

async function memoryApp() {
  const app = new Application({
    root: '/nonexistent-flags',
    configs: { app: { env: 'test' }, flags: { store: 'memory' } },
  })
  app.useProviders([HttpProvider, FlagsProvider])
  app.singleton(Logger, () => Logger.null())
  await app.start()
  apps.push(app)
  return app
}
/** A fresh request scope: its own Flags (and memo). */
const request = (app: Application) => app.createScope().resolve(Flags)

test('scope keys; percentage() and variant() are sticky per scope and spread as asked', () => {
  expect(scopeKey(null)).toBe('guest')
  expect(scopeKey('org:1')).toBe('org:1')
  expect(scopeKey({ id: 42 })).toBe('user:42')
  expect(scopeKey({ type: 'team', id: 7 })).toBe('team:7')

  const users = Array.from({ length: 10_000 }, (_, i) => ({ id: i }))
  const on = users.filter((u) => percentage(u, 10, 'salt')).length
  expect(on).toBeGreaterThan(850)
  expect(on).toBeLessThan(1150)
  const once = users.map((u) => percentage(u, 10, 'salt'))
  expect(users.map((u) => percentage(u, 10, 'salt'))).toEqual(once) // the same answer every time
  // raising the percentage keeps those already in
  expect(users.filter((u) => percentage(u, 10, 'salt')).every((u) => percentage(u, 20, 'salt'))).toBe(true)
  // another salt picks other users
  const other = users.filter((u) => percentage(u, 10, 'other'))
  expect(other.filter((u) => percentage(u, 10, 'salt')).length).toBeLessThan(250)

  const counts = { a: 0, b: 0, c: 0 }
  for (const u of users) counts[variant(u, { a: 50, b: 30, c: 20 }, 'v')]++
  expect(counts.a).toBeGreaterThan(4700)
  expect(counts.b).toBeGreaterThan(2750)
  expect(counts.c).toBeGreaterThan(1750)
})

test('defineFlag refuses a bad name; an unknown flag is an error', async () => {
  expect(() => defineFlag('no spaces', () => true)).toThrow('is not a flag name')
  const app = await memoryApp()
  await expect(request(app).active('never-defined')).rejects.toThrow('No flag named "never-defined"')
})

describe('resolution (memory store)', () => {
  test('resolved once per scope and stored; remembered within a request; typed values', async () => {
    const app = await memoryApp()
    calls = 0
    const flags = request(app)
    expect(await flags.active(Beta, { id: 'ada' })).toBe(true)
    expect(await flags.active(Beta, { id: 'ada' })).toBe(true)
    expect(await flags.active(Beta, { id: 'bob' })).toBe(false)
    expect(calls).toBe(2)
    // another request reads the stored values: the resolver does not run again
    expect(await request(app).active(Beta, { id: 'ada' })).toBe(true)
    expect(calls).toBe(2)
    const limit: number = await flags.value(Limit, { id: 'x', plan: 'pro' } as never)
    expect(limit).toBe(10_000)
    expect(['blue', 'green']).toContain(await flags.value(Color, { id: 'ada' }))
    expect(await flags.values([Beta, Limit], { id: 'ada' })).toEqual({ 'test-beta': true, 'test-limit': 100 })
    expect(await flags.for({ type: 'team', id: 1 }).value(Limit)).toBe(100)
  })

  test('the stored value wins over a changed resolver; purge makes everyone resolve again', async () => {
    const app = await memoryApp()
    const flags = request(app)
    const first = await flags.value(Rollout, { id: 'u1' })
    expect(await request(app).value(Rollout, { id: 'u1' })).toBe(first)
    expect(await request(app).purge(Rollout)).toBeGreaterThan(0)
    expect(typeof (await request(app).value(Rollout, { id: 'u1' }))).toBe('boolean')
  })

  test('activate, deactivate, set, forget; everyone overrides stored and future scopes; events', async () => {
    const app = await memoryApp()
    const seen: string[] = []
    const bus = app.resolve(EventBus)
    bus.on(FlagResolved, ({ name, scope, value }) => {
      seen.push(`resolved:${name}:${scope}:${value}`)
    })
    bus.on(FlagUpdated, ({ name, scope, value }) => {
      seen.push(`updated:${name}:${scope}:${value}`)
    })
    const flags = request(app)
    const bob = { id: 'bob' }
    expect(await flags.active(Beta, bob)).toBe(false)
    await flags.activate(Beta, bob)
    expect(await request(app).active(Beta, bob)).toBe(true)
    await flags.set(Limit, bob, 500)
    expect(await request(app).value(Limit, bob)).toBe(500)
    await flags.deactivate(Beta, bob)
    expect(await request(app).active(Beta, bob)).toBe(false)
    await flags.forget(Beta, bob)
    expect(await request(app).active(Beta, bob)).toBe(false) // resolved again: bob is not ada

    await flags.activateForEveryone(Beta)
    expect(await request(app).active(Beta, bob)).toBe(true) // a stored scope
    expect(await request(app).active(Beta, { id: 'new' })).toBe(true) // a scope never seen
    await flags.deactivateForEveryone(Beta)
    expect(await request(app).active(Beta, { id: 'ada' })).toBe(false)
    expect(seen.slice(0, 3)).toEqual([
      'resolved:test-beta:user:bob:false',
      'updated:test-beta:user:bob:true',
      'updated:test-limit:user:bob:500',
    ])
    expect(seen).toContain('updated:test-beta:*:true')
  })

  test('a global flag has one value for everyone; the default scope is the signed-in user, else the guest', async () => {
    const app = await memoryApp()
    const flags = request(app)
    expect(await flags.active(Kill, { id: 'a' })).toBe(false)
    await flags.activate(Kill, { id: 'whoever' })
    expect(await request(app).active(Kill, { id: 'b' })).toBe(true)
    expect(await request(app).active(Beta)).toBe(false) // outside a request: the guest
  })

  test('each check is reported to Instrumentation with its source', async () => {
    const app = await memoryApp()
    const sources: string[] = []
    app.resolve(Instrumentation).observe((o) => {
      if (o.kind === 'flag') sources.push(String(o.data.source))
    })
    const flags = request(app)
    await flags.active(Beta, { id: 'carl' })
    await flags.active(Beta, { id: 'carl' })
    await request(app).active(Beta, { id: 'carl' })
    expect(sources).toEqual(['resolver', 'memo', 'store'])
  })
})

test('flag() middleware: 404 when off, 403 or a redirect on request, a value to match; the signed-in user', async () => {
  const app = await memoryApp()
  // stands in for @cslug/auth: ?user=ada signs in ada
  const signIn: MiddlewareFn = async (ctx, next) => {
    const id = ctx.request.query('user')
    Object.assign(ctx, { auth: { userOrNull: () => (id ? { id } : null) } })
    return next()
  }
  app.resolve(Router).load((r) => {
    r.group({ middleware: [signIn] }, (r) => {
      r.get('/beta', () => 'beta').middleware(flag(Beta))
      r.get('/beta-403', () => 'beta').middleware(flag(Beta, { status: 403 }))
      r.get('/beta-redirect', () => 'beta').middleware(flag(Beta, { redirect: '/waitlist' }))
      r.get('/green', () => 'green').middleware(flag(Color, { value: 'green' }))
    })
  })
  const kernel = app.resolve(HttpKernel).compile()
  const call = (path: string) =>
    kernel.handle(new Request(`http://x${path}`, { headers: { accept: 'application/json' } }))
  expect((await call('/beta?user=ada')).status).toBe(200)
  expect((await call('/beta?user=bob')).status).toBe(404)
  expect((await call('/beta-403?user=bob')).status).toBe(403)
  const r = await kernel.handle(new Request('http://x/beta-redirect?user=bob', { headers: { accept: 'text/html' } }))
  expect([r.status, r.headers.get('location')]).toEqual([302, '/waitlist'])
  const color = await request(app).value(Color, { id: 'zoe' })
  expect((await call('/green?user=zoe')).status).toBe(color === 'green' ? 200 : 404)
})

test('the fake: set for everyone or one scope; others resolve in memory', async () => {
  const app = await memoryApp()
  const fake = installFlagsFake(app)
  fake.set(Beta, true)
  fake.set(Color, 'green', { id: 'ada' })
  const flags = request(app)
  expect(await flags.active(Beta, { id: 'bob' })).toBe(true)
  expect(await flags.value(Color, { id: 'ada' })).toBe('green')
  expect(await flags.value(Limit, { id: 'x' })).toBe(100)
  expect(fake.store).toBeInstanceOf(MemoryFlagStore)
  fake.reset()
  expect(await request(app).active(Beta, { id: 'bob' })).toBe(false)
})

test('types: numbers and booleans widen, variant names stay a union', async () => {
  const app = await memoryApp()
  const limit: number = await request(app).value(Limit, { id: 'a' })
  const color: 'blue' | 'green' = await request(app).value(Color, { id: 'a' })
  // @ts-expect-error not a variant of test-color
  await request(app).set(Color, { id: 'a' }, 'purple')
  expect(typeof limit).toBe('number')
  expect(['blue', 'green']).toContain(color)
})
