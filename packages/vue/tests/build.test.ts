import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Application } from '@cslug/core'
import { componentId, vuePackages } from '../src'
import { findIslands } from '../src/build-entry'
import { build, FIXTURE, vueApp } from './support'

const OUT = join(FIXTURE, 'public/build')

describe('the asset build (guide 08 § asset pipeline)', () => {
  afterAll(() => rmSync(OUT, { recursive: true, force: true }))

  test('findIslands: every component used with hydrate, in resources/ and in Vue packages', () => {
    const tests = realpathSync(import.meta.dir)
    expect(findIslands(FIXTURE).map((f) => relative(tests, realpathSync(f)))).toEqual([
      // imported by name from @acme/ui (its package.json maps Toggle) and used in the package's own views
      'fixture-packages/acme-ui/src/toggle.vue',
      'fixture/resources/components/counter.vue',
      'fixture/resources/components/day-card.vue',
      'fixture/resources/components/map-widget.vue',
      'fixture/resources/components/with-id.vue',
    ])
  })

  test('vuePackages: the dependencies that declare components, a runtime or views under "cslug"', () => {
    const [acme, ...rest] = vuePackages(FIXTURE)
    expect(rest).toEqual([])
    expect(acme?.name).toBe('@acme/ui')
    expect(Object.keys(acme?.components ?? {})).toEqual(['Toggle', 'Menu'])
    expect(acme?.runtime).toEndWith('acme-ui/src/runtime.ts')
    expect(acme?.views).toEndWith('acme-ui/src/views')
  })

  test('a component of a package has the id pkg:<package>/<path>; the app keeps its paths', () => {
    expect(componentId(join(import.meta.dir, 'fixture-packages/acme-ui/src/toggle.vue'), FIXTURE)).toBe(
      'pkg:@acme/ui/src/toggle',
    )
    expect(componentId(join(FIXTURE, 'resources/components/counter.vue'), FIXTURE)).toBe('components/counter')
    expect(componentId(join(FIXTURE, 'node_modules/@acme/ui/src/menu.vue'), FIXTURE)).toBe('pkg:@acme/ui/src/menu')
  })

  test('production: hashed entry + CSS, one chunk per island, Vue shared, browser-only code', async () => {
    const { manifest } = await build()
    expect(manifest.entries.client?.js).toMatch(/^\/build\/resources\/client-[a-z0-9]{8}\.js$/)
    expect(manifest.entries.client?.css).toEqual([
      expect.stringMatching(/^\/build\/resources\/client-[a-z0-9]{8}\.css$/),
    ])
    expect(Object.keys(manifest.islands).sort()).toEqual([
      'components/counter',
      'components/day-card',
      'components/map-widget',
      'components/with-id',
      'pkg:@acme/ui/src/toggle',
    ])
    // a package outside the app (a linked workspace package) is built too, under the build folder
    expect(manifest.islands['pkg:@acme/ui/src/toggle']).toMatch(
      /^\/build\/cslug-build-entries\/[\w-]+-[a-z0-9]{8}\.js$/,
    )
    expect(manifest.runtimes?.['@acme/ui']).toMatch(/^\/build\/cslug-build-entries\/runtime-[\w-]+-[a-z0-9]{8}\.js$/)
    expect(existsSync(join(FIXTURE, 'cslug-build-entries'))).toBe(false) // the temporary entries are removed
    const runtime = readFileSync(join(FIXTURE, 'public', manifest.runtimes?.['@acme/ui'] ?? ''), 'utf8')
    expect(runtime).toContain('data-acme-menu')
    expect(JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'))).toEqual(manifest)

    const css = readFileSync(join(FIXTURE, 'public', manifest.entries.client?.css?.[0] ?? ''), 'utf8')
    expect(css).toMatch(/body\s*\{\s*color:\s*#0f766e/)
    const client = readFileSync(join(FIXTURE, 'public', manifest.entries.client?.js ?? ''), 'utf8')
    // the browser entry of @cslug/vue: no server renderer, no Node APIs, no server-side core
    for (const server of ['renderToString', 'node:', 'AsyncLocalStorage', 'compileScript'])
      expect(client).not.toContain(server)
    const island = readFileSync(join(FIXTURE, 'public', manifest.islands['components/counter'] ?? ''), 'utf8')
    expect(island.length).toBeLessThan(5000) // Vue is in a shared chunk, not in each island
  })

  test('dev: readable names, source maps', async () => {
    const { manifest } = await build({ dev: true })
    expect(manifest.entries.client?.js).toMatch(/^\/build\/resources\/client\.js\?v=[a-z0-9]{1,8}$/)
    expect(manifest.entries.client?.css).toEqual([
      expect.stringMatching(/^\/build\/resources\/client\.css\?v=[a-z0-9]{1,8}$/),
    ])
    expect(existsSync(join(OUT, 'resources/client.js.map'))).toBe(true)
  })

  test('a missing entry is a clear error', async () => {
    await expect(build({ entries: { admin: 'resources/admin.ts' } })).rejects.toThrow(
      'resources/admin.ts does not exist',
    )
  })
})

describe('serving the build', () => {
  let app: Application | undefined
  let call: (path: string, init?: RequestInit) => Promise<Response>
  beforeAll(async () => {
    await build()
    const h = await vueApp()
    app = h.app
    call = h.call
  })
  afterAll(async () => {
    await app?.shutdown()
    rmSync(OUT, { recursive: true, force: true })
  })

  test('public/ files: type, immutable caching for hashed files, 304, no traversal or dotfiles', async () => {
    const manifest = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'))
    const js = await call(manifest.entries.client.js)
    expect([js.status, js.headers.get('content-type'), js.headers.get('cache-control')]).toEqual([
      200,
      'text/javascript;charset=utf-8',
      'public, max-age=31536000, immutable',
    ])
    const img = await call('/img/dot.png')
    expect([img.status, img.headers.get('cache-control')]).toEqual([200, 'public, max-age=0, must-revalidate'])
    expect(
      (await call('/img/dot.png', { headers: { 'if-modified-since': img.headers.get('last-modified') ?? '' } })).status,
    ).toBe(304)
    // the ETag wins over If-Modified-Since: a file rewritten within the same second is not "not modified"
    const etag = img.headers.get('etag') ?? ''
    expect(etag).toMatch(/^W\/"[a-z0-9]+-[a-z0-9]+"$/)
    expect((await call('/img/dot.png', { headers: { 'if-none-match': etag } })).status).toBe(304)
    const since = img.headers.get('last-modified') ?? ''
    expect(
      (await call('/img/dot.png', { headers: { 'if-none-match': 'W/"0-0"', 'if-modified-since': since } })).status,
    ).toBe(200)
    expect((await call('/img/dot.png', { method: 'HEAD' })).headers.get('content-length')).toBe('8')
    expect((await call('/../package.json')).status).toBe(404)
    expect((await call('/%2e%2e/package.json')).status).toBe(404)
    expect((await call('/build/.hidden')).status).toBe(404)
  })
})
