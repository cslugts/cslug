import { afterAll, afterEach, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Application, Logger } from '@cslug/core'
import { HttpKernel, HttpProvider, Router } from '@cslug/http'
import { type Entry, InspectorProvider, InspectorStore, MUTATION_HEADER } from '../src'

const roots: string[] = []
const apps: Application[] = []
afterEach(async () => {
  for (const app of apps.splice(0)) await app.shutdown()
})
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

async function dashboard(env = 'development', inspector: Record<string, unknown> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'cslug-inspector-ui-'))
  roots.push(root)
  const app = new Application({ root, configs: { app: { env }, inspector } }).useProviders([
    HttpProvider,
    InspectorProvider,
  ])
  app.singleton(Logger, () => Logger.null())
  await app.start()
  apps.push(app)
  app.resolve(Router).load((r) => {
    r.get('/hello', () => 'hi')
  })
  app.resolve(HttpKernel).compile()
  const call = (path: string, init: RequestInit = {}) =>
    app.resolve(HttpKernel).handle(new Request(new URL(path, 'http://localhost'), init))
  return { app, call }
}

const entry = (id: string, kind: Entry['kind'], extra: Partial<Entry> = {}): Entry => ({
  id,
  kind,
  createdAt: Date.now(),
  summary: `${kind} ${id}`,
  tags: [],
  data: {},
  ...extra,
})

test('the page and its files, with their own Content-Security-Policy; the base path is written into the page', async () => {
  const { call } = await dashboard('development', { path: '/debug' })
  const page = await call('/debug')
  expect(page.status).toBe(200)
  expect(page.headers.get('content-security-policy')).toContain("script-src 'self'")
  const html = await page.text()
  expect(html).toContain('<body data-base="/debug">')
  expect(html).toContain('src="/debug/app.js"')
  expect((await call('/debug/app.js')).headers.get('content-type')).toContain('javascript')
  expect(await (await call('/debug/app.css')).text()).toContain('--accent')
})

test('the API: list with filters and counts, an entry with its batch and the request that dispatched a job', async () => {
  const { app, call } = await dashboard()
  app
    .resolve(InspectorStore)
    .insert([
      entry('01', 'request', { batchId: 'r1', tags: ['status:2xx'], summary: 'POST /orders → 200' }),
      entry('02', 'query', { batchId: 'r1', tags: ['slow'], data: { sql: 'select 1' } }),
      entry('03', 'job', { batchId: 'job:9', originId: 'r1' }),
    ])
  const all = (await (await call('/_inspector/api/entries')).json()) as { entries: Entry[]; counts: object }
  expect(all.entries.map((e) => e.id)).toEqual(['03', '02', '01'])
  expect(all.entries[0]).not.toHaveProperty('data') // lists carry summaries only
  expect(all.counts).toEqual({ request: 1, query: 1, job: 1 })
  const slow = (await (await call('/_inspector/api/entries?kind=query&tag=slow')).json()) as { entries: Entry[] }
  expect(slow.entries.map((e) => e.id)).toEqual(['02'])
  expect((await call('/_inspector/api/entries?kind=nope')).status).toBe(400)

  const one = (await (await call('/_inspector/api/entries/01')).json()) as { entry: Entry; related: Entry[] }
  expect(one.entry.summary).toBe('POST /orders → 200')
  expect(one.related.map((e) => e.id)).toEqual(['02', '03'])
  const job = (await (await call('/_inspector/api/entries/03')).json()) as { origin: Entry }
  expect(job.origin.id).toBe('01')
  expect((await call('/_inspector/api/entries/99')).status).toBe(404)
})

test('a mail renders in its own document: no scripts, framed only by the dashboard', async () => {
  const { app, call } = await dashboard()
  app
    .resolve(InspectorStore)
    .insert([
      entry('01', 'mail', { data: { html: '<p style="color:red">Hi</p>' } }),
      entry('02', 'mail', { data: { text: 'a < b' } }),
    ])
  const res = await call('/_inspector/api/entries/01/mail')
  expect(await res.text()).toBe('<p style="color:red">Hi</p>')
  expect(res.headers.get('content-security-policy')).toStartWith("default-src 'none'; style-src 'unsafe-inline'")
  expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  expect(await (await call('/_inspector/api/entries/02/mail')).text()).toBe('<pre>a &lt; b</pre>')
})

test('clear and pause need the inspector header (a page on another site cannot send it)', async () => {
  const { app, call } = await dashboard()
  const store = app.resolve(InspectorStore)
  store.insert([entry('01', 'log')])
  expect((await call('/_inspector/api/entries', { method: 'DELETE' })).status).toBe(400)
  const headers = { [MUTATION_HEADER]: '1', 'content-type': 'application/json' }
  expect(await (await call('/_inspector/api/entries', { method: 'DELETE', headers })).json()).toEqual({ deleted: 1 })
  const paused = await call('/_inspector/api/pause', {
    method: 'POST',
    headers,
    body: JSON.stringify({ paused: true }),
  })
  expect(await paused.json()).toEqual({ paused: true })
  expect(store.paused).toBe(true)
})

test("the dashboard's own requests are not recorded, even at a custom path", async () => {
  const { app, call } = await dashboard('development', { path: '/debug' })
  await call('/debug/api/entries')
  await call('/hello')
  await Bun.sleep(350)
  expect(
    app
      .resolve(InspectorStore)
      .list({ kind: 'request' })
      .map((e) => e.data.path),
  ).toEqual(['/hello'])
})

test('outside development there is no dashboard', async () => {
  const { call } = await dashboard('production')
  expect((await call('/_inspector')).status).toBe(404)
  expect((await call('/_inspector/api/entries')).status).toBe(404)
})
