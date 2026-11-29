import { afterAll, expect, test } from 'bun:test'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { FIXTURE } from './support'

afterAll(() => rmSync(join(FIXTURE, 'public'), { recursive: true, force: true }))

/** `cslug build` of the fixture app, in a child process (a second Bun.build in a test process fails). */
async function build() {
  const script = `import { buildAssets } from '@cslug/vue/build'
const r = await buildAssets({ root: ${JSON.stringify(FIXTURE)} })
console.log(JSON.stringify(r.manifest))`
  const proc = Bun.spawn([process.execPath, '-e', script], { cwd: FIXTURE, stdout: 'pipe', stderr: 'pipe' })
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  if (code !== 0) throw new Error(err)
  return JSON.parse(out.trim().split('\n').at(-1) as string)
}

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
