import { afterAll, afterEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  Application,
  Cache,
  ConsoleIO,
  Event,
  EventBus,
  Instrumentation,
  Logger,
  NotFoundError,
  runInContext,
} from '@cslug/core'
import { HttpKernel, HttpProvider, Router } from '@cslug/http'
import {
  type Entry,
  InspectorClearCommand,
  InspectorProvider,
  InspectorPruneCommand,
  InspectorStore,
  inspectorEnabled,
  pruneStore,
  redact,
} from '../src'

const roots: string[] = []
const apps: Application[] = []
afterEach(async () => {
  for (const app of apps.splice(0)) await app.shutdown()
})
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

class CheckedIn extends Event<{ bookingId: string }>('booking.checked_in') {}

async function inspectorApp(env: string | undefined, inspector: Record<string, unknown> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'cslug-inspector-'))
  roots.push(root)
  const app = new Application({
    root,
    configs: { app: { env, url: 'https://example.test' }, inspector },
  }).useProviders([HttpProvider, InspectorProvider])
  app.singleton(Logger, () => Logger.null())
  await app.start()
  apps.push(app)
  const upstream = Bun.serve({ port: 0, fetch: () => Response.json({ ok: true }) })
  app.resolve(Router).load((r) => {
    r.post('/bookings/:id/check-in', async (ctx) => {
      ctx.log.info('checking in', { bookingId: ctx.params.id })
      await CheckedIn.emit({ bookingId: ctx.params.id as string })
      await ctx.resolve(Cache).remember(`booking:${ctx.params.id}`, '1m', () => 'cached')
      await fetch(`http://localhost:${upstream.port}/rates`)
      return { checkedIn: true }
    })
    r.get('/missing', () => {
      throw new NotFoundError('booking')
    })
    r.get('/_inspector/api/entries', (ctx) => {
      ctx.log.info('own traffic')
      return []
    })
  })
  app.resolve(HttpKernel).compile()
  const call = (path: string, init: RequestInit = {}) =>
    app.resolve(HttpKernel).handle(new Request(new URL(path, 'http://example.test'), init))
  const flushed = async () => {
    await Bun.sleep(10) // the request is reported once its body is read
    await app.shutdown() // flushes and closes
    apps.splice(apps.indexOf(app), 1)
    upstream.stop(true)
    return new InspectorStore(join(root, '.cslug/inspector.sqlite'))
  }
  return { app, root, call, flushed }
}

describe('the development-only gate', () => {
  for (const env of ['test', 'staging', 'production', undefined])
    test(`APP_ENV=${env}: nothing observed, no store, no file`, async () => {
      const { app, root, call } = await inspectorApp(env, { enabled: true })
      expect(inspectorEnabled(app)).toBe(false)
      expect(app.resolve(Instrumentation).active).toBe(false)
      expect(app.has(InspectorStore)).toBe(false)
      await call('/missing')
      expect(existsSync(join(root, '.cslug'))).toBe(false)
    })

  test('development, but inspector.enabled false: off', async () => {
    const { app } = await inspectorApp('development', { enabled: false })
    expect(app.resolve(Instrumentation).active).toBe(false)
  })
})

describe('recording (development)', () => {
  test('a request and everything it did share its batch: log, event, cache, outgoing HTTP', async () => {
    const { call, flushed } = await inspectorApp('development')
    const res = await call('/bookings/b1/check-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer abc', cookie: 'session=1' },
      body: JSON.stringify({ note: 'late', password: 'hunter2' }),
    })
    expect(res.status).toBe(200)
    const store = await flushed()
    const requestId = res.headers.get('x-request-id') as string
    const related = store.related(requestId)
    const kinds = related.map((e) => e.kind)
    expect(kinds).toEqual(expect.arrayContaining(['log', 'event', 'cache', 'http_client', 'request']))
    const request = related.find((e) => e.kind === 'request') as Entry
    expect(request.summary).toMatch(/^POST \/bookings\/b1\/check-in → 200 · [\d.]+ ms$/)
    expect(request.tags).toEqual(['status:2xx'])
    expect(request.data.payload).toEqual({ note: 'late', password: '[redacted]' })
    expect(request.data.headers).toMatchObject({ authorization: '[redacted]', cookie: '[redacted]' })
    expect(request.data.response).toBe('{"checkedIn":true}')
    expect(related.find((e) => e.kind === 'event')?.summary).toBe('booking.checked_in')
    expect(related.find((e) => e.kind === 'cache')).toMatchObject({ summary: 'remember booking:b1', tags: ['miss'] })
    expect(related.find((e) => e.kind === 'http_client')?.summary).toMatch(/^GET http:\/\/localhost:\d+\/rates → 200$/)
    expect(related.find((e) => e.kind === 'log' && e.data.msg === 'checking in')?.data).toMatchObject({
      level: 'info',
      bookingId: 'b1',
    })
    store.close()
  })

  test("exceptions are recorded; the inspector's own paths and health checks are not, nor their logs", async () => {
    const { call, flushed } = await inspectorApp('development')
    await call('/missing')
    await call('/_inspector/api/entries')
    await call('/health/live')
    const store = await flushed()
    const exception = store.list({ kind: 'exception' })
    expect(exception.map((e) => [e.summary, e.tags])).toEqual([
      [expect.stringContaining('NotFoundError'), ['status:4xx']],
    ])
    expect(store.list({ kind: 'request' }).map((e) => e.data.path)).toEqual(['/missing'])
    expect(store.list({ kind: 'log' }).map((e) => e.data.msg)).not.toContain('own traffic')
    expect(
      store
        .list({ kind: 'log' })
        .filter((e) => e.data.msg === 'request')
        .map((e) => e.data.path),
    ).toEqual(['/missing'])
    store.close()
  })

  test('watch and ignore.paths narrow what is recorded; a paused store records nothing', async () => {
    const { app, call, flushed } = await inspectorApp('development', {
      watch: ['request'],
      ignore: { paths: ['/bookings/*/check-in'] },
    })
    await call('/missing')
    await call('/bookings/b2/check-in', { method: 'POST' })
    await app.resolve(EventBus).emit(CheckedIn, { bookingId: 'b3' }) // not watched
    await Bun.sleep(400) // written
    app.resolve(InspectorStore).paused = true
    await call('/missing')
    const store = await flushed()
    expect(store.counts()).toEqual({ request: 1 })
    store.close()
  })
})

describe('the store', () => {
  test('list filters (kind, tag, text, before), related includes jobs dispatched by the request', () => {
    const store = new InspectorStore(':memory:')
    const entry = (id: string, kind: Entry['kind'], extra: Partial<Entry> = {}): Entry => ({
      id,
      kind,
      createdAt: Date.now(),
      summary: `${kind} ${id}`,
      tags: [],
      data: {},
      ...extra,
    })
    store.insert([
      entry('01', 'request', { batchId: 'r1', tags: ['status:2xx'] }),
      entry('02', 'query', { batchId: 'r1', tags: ['slow'], summary: 'select 100% of rows' }),
      entry('03', 'job', { batchId: 'job:9', originId: 'r1' }),
      entry('04', 'query', { batchId: 'r2' }),
    ])
    expect(store.list().map((e) => e.id)).toEqual(['04', '03', '02', '01'])
    expect(store.list({ kind: 'query' }).map((e) => e.id)).toEqual(['04', '02'])
    expect(store.list({ tag: 'slow' }).map((e) => e.id)).toEqual(['02'])
    expect(store.list({ q: '100%' }).map((e) => e.id)).toEqual(['02'])
    expect(store.list({ before: '03' }).map((e) => e.id)).toEqual(['02', '01'])
    expect(store.related('r1').map((e) => e.id)).toEqual(['01', '02', '03'])
    expect(store.counts()).toEqual({ request: 1, query: 2, job: 1 })
    expect(store.prune(0, 2)).toBe(2)
    expect(store.list().map((e) => e.id)).toEqual(['04', '03'])
    expect(store.clear()).toBe(2)
  })

  test('two processes write to the same file (cslug dev runs web, worker and scheduler apart)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'cslug-inspector-'))
    roots.push(root)
    const file = join(root, '.cslug/inspector.sqlite')
    const store = new InspectorStore(file)
    const script = `
      import { InspectorStore } from ${JSON.stringify(join(import.meta.dir, '../src/store.ts'))}
      const s = new InspectorStore(${JSON.stringify(file)})
      for (let i = 0; i < 50; i++)
        s.insert([{ id: Bun.randomUUIDv7(), kind: 'job', createdAt: Date.now(), summary: 'worker', tags: [], data: {} }])
      s.close()`
    const child = Bun.spawn([process.execPath, '-e', script], { stderr: 'pipe' })
    for (let i = 0; i < 50; i++)
      store.insert([
        { id: Bun.randomUUIDv7(), kind: 'request', createdAt: Date.now(), summary: 'web', tags: [], data: {} },
      ])
    expect(await child.exited).toBe(0)
    expect(store.counts()).toEqual({ request: 50, job: 50 })
    store.close()
  })

  test('pruneStore keeps inspector.keep and inspector.maxEntries', () => {
    const app = new Application({ configs: { inspector: { keep: '1h', maxEntries: 2 } } })
    const store = new InspectorStore(':memory:')
    const now = Date.now()
    const at = (id: string, ago: number): Entry => ({
      id,
      kind: 'log',
      createdAt: now - ago,
      summary: id,
      tags: [],
      data: {},
    })
    store.insert([at('01', 2 * 3_600_000), at('02', 60_000), at('03', 30_000), at('04', 0)])
    expect(pruneStore(app, store, now)).toBe(2)
    expect(store.list().map((e) => e.id)).toEqual(['04', '03'])
  })
})

test('redact: secret keys and headers, JSON-safe values', () => {
  const circular: Record<string, unknown> = { a: 1 }
  circular.self = circular
  expect(
    redact(
      {
        password: 'x',
        apiToken: 'y',
        nested: { creditCardNumber: '4242', ok: 1n, at: new Date(0) },
        'x-csrf-token': 'z',
        bytes: new Uint8Array(3),
        circular,
        mine: 'secret-ish',
      },
      ['mine'],
    ),
  ).toEqual({
    password: '[redacted]',
    apiToken: '[redacted]',
    nested: { creditCardNumber: '[redacted]', ok: '1', at: '1970-01-01T00:00:00.000Z' },
    'x-csrf-token': '[redacted]',
    bytes: '[3 bytes]',
    circular: { a: 1, self: '[circular]' },
    mine: '[redacted]',
  })
})

describe('commands', () => {
  class Captured extends ConsoleIO {
    out = ''
    override write(text: string) {
      this.out += text
    }
    override error(text: string) {
      this.out += text
    }
  }

  test('inspector:clear and inspector:prune refuse outside development', async () => {
    const { app } = await inspectorApp('production')
    const io = new Captured()
    app.instance(ConsoleIO, io)
    const code = await runInContext({ app, scope: app }, () => new InspectorClearCommand().handle())
    expect(code).toBe(1)
    expect(io.out).toContain('only with APP_ENV=development')
  })

  test('inspector:clear deletes every entry; inspector:prune --all too', async () => {
    const { app } = await inspectorApp('development')
    const io = new Captured()
    app.instance(ConsoleIO, io)
    const store = app.resolve(InspectorStore)
    store.insert([{ id: '01', kind: 'log', createdAt: Date.now(), summary: '', tags: [], data: {} }])
    expect(await runInContext({ app, scope: app }, () => new InspectorClearCommand().handle())).toBe(0)
    expect(io.out).toContain('1 entries deleted')
    expect(await runInContext({ app, scope: app }, () => new InspectorPruneCommand().handle({ all: true }))).toBe(0)
  })
})
