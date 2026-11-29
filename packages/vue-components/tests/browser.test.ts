import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Application } from '@cslug/core'
import { HttpKernel, Router } from '@cslug/http'
import { csrf, session } from '@cslug/http/middleware'
import { v } from '@cslug/validation'
import { view } from '@cslug/vue'
import { build, FIXTURE, testApp } from './support'

const chrome = Bun.which('google-chrome') ?? Bun.which('chromium')
const RegisterSchema = v.object({ email: v.email() })

/** Load a page in headless Chrome and return its DOM once the page's scripts ran. */
async function inChrome(url: string): Promise<string> {
  const profile = mkdtempSync(join(tmpdir(), 'cslug-ui-chrome-'))
  const proc = Bun.spawn(
    [
      chrome as string,
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--no-first-run',
      `--user-data-dir=${profile}`,
      '--enable-logging=stderr',
      '--v=0',
      '--virtual-time-budget=8000',
      '--dump-dom',
      url,
    ],
    { stdout: 'pipe', stderr: 'pipe', timeout: 60_000 },
  )
  const [dom, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()])
  await proc.exited
  if (process.env.CS_DEBUG)
    console.log(
      err
        .split('\n')
        .filter((l) => l.includes('CONSOLE'))
        .join('\n'),
    )
  rmSync(profile, { recursive: true, force: true })
  return dom
}

describe.skipIf(!chrome)('overlays in a real browser (Chrome headless)', () => {
  let app: Application | undefined
  let base = ''
  beforeAll(async () => {
    await build({ entries: { client: 'resources/client.ts', driver: 'resources/driver.ts' }, dev: true })
    const Page = (await import(`${FIXTURE}/resources/views/overlays.vue`)).default
    app = await testApp()
    app.resolve(Router).load((r) => {
      r.group({ middleware: [session(), csrf()] }, (r) => {
        r.get('/overlays', () => view(Page))
        r.get('/cb-search', ({ request }) => {
          const q = (request.query('q') ?? '').toLowerCase()
          return [
            { value: 'a1', label: 'Ada Lovelace' },
            { value: 'a2', label: 'Alan Turing' },
            { value: 'a3', label: 'Grace Hopper' },
          ].filter((a) => a.label.toLowerCase().includes(q))
        })
        r.post('/island-register', async ({ request }) => {
          await request.validate(RegisterSchema)
          return { ok: true }
        }).validates(RegisterSchema)
      })
    })
    const kernel = app.resolve(HttpKernel)
    kernel.compile()
    base = `http://127.0.0.1:${kernel.listen({ port: 0, hostname: '127.0.0.1' }).port}`
  }, 60_000)
  afterAll(async () => {
    await app?.shutdown()
    rmSync(join(FIXTURE, 'public'), { recursive: true, force: true })
  })

  test('dialogs, the menu, tabs, accordion, dismiss, island-controlled components and toasts behave', async () => {
    const dom = await inChrome(`${base}/overlays`)
    const raw = /<pre id="results">([\s\S]*?)<\/pre>/.exec(dom)?.[1] ?? ''
    expect(raw).not.toStartWith('ERROR')
    const r = JSON.parse(raw.replace(/&quot;/g, '"').replace(/&amp;/g, '&'))
    expect(r).toMatchObject({
      dialogOpened: true,
      focusInDialog: true,
      dialogClosed: true,
      confirmOpened: true,
      confirmForm: ['post', 'DELETE', true],
      menuOpen: true,
      menuFocus1: true,
      menuFocus2: true,
      menuTypeahead: true,
      menuWraps: true,
      menuExpanded: 'true',
      menuClosedAfterItem: true,
      tabClicked: ['true', false, true],
      tabArrow: ['true', true, '#t=2'],
      accordion: [false, true],
      alertGone: true,
      islandDialogOpen: [true, 'true'],
      islandDialogClosed: ['false', '1'],
      islandTab: ['1', 'true'],
      toast: 'Copied',
      liveError: [expect.stringMatching(/email/i), 'true'],
      submitted: ['yes', true],
      shellCollapsed: [true, 'collapsed'],
      shellExpanded: [false, 'expanded'],
      shellDrawer: [true, false],
      navCurrent: 'page',
      selectAll: [2, 0, 'post'],
      chartTooltip: ['b', true],
      comboStatic: ['Grape', 'grape', 'false'], // closed after the choice
      comboSearchInitial: 'Ada Lovelace', // the label of the current value
      comboSearch: ['Alan Turing', 'grape|a2', 'a2'],
      comboCleared: ['', 'grape|'],
    })
  }, 90_000)
})
