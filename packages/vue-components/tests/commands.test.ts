import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Application, ConsoleIO, Logger } from '@cslug/core'
import { UiAddCommand, UiDiffCommand, UiThemeCommand } from '../src/provider'
import { TestIO } from './support'

let dir = ''
let app: Application | undefined
afterEach(async () => {
  await app?.shutdown()
  app = undefined
  rmSync(dir, { recursive: true, force: true })
})

/** An empty app in a temporary folder, with the command output captured. */
async function project(
  client = "import { mountIslands } from '@cslug/vue'\nimport '@cslug/vue-components/theme.css'\n",
) {
  dir = mkdtempSync(join(tmpdir(), 'cslug-ui-'))
  mkdirSync(join(dir, 'resources'), { recursive: true })
  writeFileSync(join(dir, 'resources/client.ts'), client)
  app = new Application({ root: dir, configs: { app: { env: 'test' } } })
  const io = new TestIO()
  app.singleton(ConsoleIO, () => io)
  app.singleton(Logger, () => Logger.null())
  await app.start()
  return io
}
const file = (path: string) => readFileSync(join(dir, path), 'utf8')

describe('cslug ui:add, ui:diff, ui:theme (guide 32)', () => {
  test('ui:add copies components and what they use, importing helpers from the package; keeps copies', async () => {
    const io = await project()
    await new UiAddCommand().handle({ names: 'button,alert', force: false })
    for (const f of ['spinner', 'button', 'icon', 'alert'])
      expect(existsSync(join(dir, `resources/components/ui/${f}.vue`)), f).toBe(true)
    expect(file('resources/components/ui/button.vue')).toContain("from '@cslug/vue-components'")
    expect(io.out).toContain('✓ created resources/components/ui/button.vue')

    writeFileSync(join(dir, 'resources/components/ui/button.vue'), 'mine')
    await new UiAddCommand().handle({ names: 'button', force: false })
    expect(file('resources/components/ui/button.vue')).toBe('mine')
    expect(io.out).toContain('resources/components/ui/button.vue exists (--force to replace it')
    await new UiAddCommand().handle({ names: 'button', force: true })
    expect(file('resources/components/ui/button.vue')).toContain('cs-button')
  })

  test('ui:diff: identical copies, then the lines that differ', async () => {
    const io = await project()
    await new UiAddCommand().handle({ names: 'badge', force: false })
    await new UiDiffCommand().handle({ name: undefined })
    expect(io.out).toContain('1 copy identical to the package')
    const path = join(dir, 'resources/components/ui/badge.vue')
    writeFileSync(path, file('resources/components/ui/badge.vue').replace('border-radius: 999px', 'border-radius: 0'))
    await new UiDiffCommand().handle({ name: 'badge' })
    expect(io.out).toContain('- yours, + @cslug/vue-components')
    expect(io.out).toContain('-     border-radius: 0;')
    expect(io.out).toContain('+     border-radius: 999px;')
  })

  test('ui:theme writes the preset and imports it after the theme', async () => {
    const io = await project()
    await new UiThemeCommand().handle({ name: 'rose' })
    expect(file('resources/styles/theme.css')).toContain('--cs-primary: oklch(0.55 0.2 16)')
    expect(file('resources/client.ts')).toContain(
      "import '@cslug/vue-components/theme.css'\nimport './styles/theme.css'\n",
    )
    await new UiThemeCommand().handle({ name: 'zinc' }) // again: the import is not added twice
    expect(file('resources/client.ts').match(/styles\/theme\.css/g)).toHaveLength(1)
    expect(await new UiThemeCommand().handle({ name: 'pink' })).toBe(1)
    expect(io.out).toContain('Unknown theme "pink"')
  })
})
