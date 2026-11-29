import { Application, ConsoleIO, Logger } from '@cslug/core'
import { HttpProvider } from '@cslug/http'
import { registerVueLoader, renderPage, VueProvider } from '@cslug/vue'
import { type Component, defineComponent, h } from 'vue'

export const FIXTURE = `${import.meta.dir}/fixture`
registerVueLoader(FIXTURE)

/** A started app (Vue + HTTP) rooted at the fixture, or at `root`. */
export async function testApp(root = FIXTURE) {
  const app = new Application({ root, configs: { app: { env: 'test', key: 'k'.repeat(32) } } })
  app.useProviders([VueProvider, HttpProvider])
  app.singleton(Logger, () => Logger.null())
  await app.start()
  return app
}

/** Render `component` with props and slots (a slot is text or a render function) inside a page; HTML and state. */
export async function render(
  component: Component,
  props: Record<string, unknown> = {},
  // biome-ignore lint/suspicious/noExplicitAny: slots receive their own props
  slots: Record<string, string | ((props: any) => unknown)> = {},
) {
  const page = defineComponent({
    setup: () => () =>
      h('main', [
        h(
          component,
          props,
          Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, typeof v === 'string' ? () => v : v])),
        ),
      ]),
  })
  const { html, state } = await renderPage(page)
  const body = /<main>([\s\S]*)<\/main>/.exec(html)?.[1] ?? html
  // Vue's fragment and v-if markers do not matter to the tests
  return { html: body.replace(/<!--\[-->|<!--\]-->|<!--v-if-->|<!---->/g, ''), page: html, state }
}

/** Collects what a command writes. */
export class TestIO extends ConsoleIO {
  out = ''
  override write(text: string) {
    this.out += text
  }
  override error(text: string) {
    this.out += text
  }
}

/** `cslug build` of the fixture app, in a child process (a second Bun.build in a test process fails). */
export async function build(options: { entries?: Record<string, string>; dev?: boolean } = {}) {
  const script = `import { buildAssets } from '@cslug/vue/build'
const r = await buildAssets({ ...${JSON.stringify(options)}, root: ${JSON.stringify(FIXTURE)} })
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
