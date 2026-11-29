import { afterAll, expect, test } from 'bun:test'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { build, FIXTURE } from './support'

afterAll(() => rmSync(join(FIXTURE, 'public'), { recursive: true, force: true }))

test('the browser build: the component script, a component as an island, the theme CSS; no server code', async () => {
  const manifest = await build()
  const runtime = manifest.runtimes['@cslug/vue-components'] as string
  expect(runtime).toBeString()
  const js = readFileSync(join(FIXTURE, 'public', runtime), 'utf8')
  expect(js).toContain('data-cs-theme-toggle')
  expect(js).toContain('data-cs-dismiss')
  const island = manifest.islands['pkg:@cslug/vue-components/src/components/button'] as string
  expect(island).toBeString()
  const css = readFileSync(join(FIXTURE, 'public', manifest.entries.client.css[0]), 'utf8')
  expect(css).toContain('--cs-primary')
  expect(css).toContain('@layer cslug.tokens')
  // nothing of the server side (commands, node APIs) reaches the browser
  for (const out of [runtime, island, manifest.entries.client.js as string]) {
    const code = readFileSync(join(FIXTURE, 'public', out), 'utf8')
    for (const server of ['node:fs', 'ui:add', 'renderToString']) expect(code, out).not.toContain(server)
  }
}, 60_000)
