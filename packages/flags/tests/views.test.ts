import { afterEach, expect, test } from 'bun:test'
import { Application, Logger } from '@cslug/core'
import { HttpKernel, HttpProvider, type MiddlewareFn, Router } from '@cslug/http'
import { view } from '@cslug/vue'
import { defineComponent, h } from 'vue'
import { defineFlag, FlagsProvider } from '../src'
import { Flag, useFlag, useFlagActive } from '../src/vue'

const Shared = defineFlag('view-shared', (user: { id: string } | null) => user?.id === 'ada')
const Tone = defineFlag('view-tone', (user: { id: string } | null) => (user?.id === 'ada' ? 'warm' : 'cool'))
const Secret = defineFlag('view-secret', () => 'not for the browser')

let app: Application | undefined
afterEach(async () => {
  await app?.shutdown()
  app = undefined
})

const Page = defineComponent({
  setup() {
    const on = useFlagActive(Shared)
    const tone: 'warm' | 'cool' | undefined = useFlag(Tone)
    const secret = useFlag(Secret)
    return () =>
      h('main', [
        h('p', `on=${on} tone=${tone} secret=${String(secret)}`),
        h(Flag, { flag: Shared }, { default: () => h('b', 'beta'), else: () => h('i', 'classic') }),
        h(Flag, { flag: Tone, value: 'cool' }, { default: () => h('em', 'cool!') }),
      ])
  },
})

test('only the flags in `share` reach views, resolved for the signed-in user; <Flag> picks a slot', async () => {
  app = new Application({
    root: '/nonexistent-flags-views',
    configs: { app: { env: 'test' }, flags: { store: 'memory', share: [Shared, Tone] } },
  })
  app.useProviders([HttpProvider, FlagsProvider])
  app.singleton(Logger, () => Logger.null())
  await app.start()
  const signIn: MiddlewareFn = async (ctx, next) => {
    const id = ctx.request.query('user')
    Object.assign(ctx, { auth: { userOrNull: () => (id ? { id } : null) } })
    return next()
  }
  app.resolve(Router).load((r) => {
    r.get('/page', () => view(Page)).middleware(signIn)
  })
  const kernel = app.resolve(HttpKernel).compile()
  const page = async (query: string) => (await kernel.handle(new Request(`http://x/page${query}`))).text()
  const ada = await page('?user=ada')
  expect(ada).toContain('on=true tone=warm secret=undefined')
  expect(ada).toContain('<b>beta</b>')
  expect(ada).not.toContain('cool!')
  const guest = await page('')
  expect(guest).toContain('on=false tone=cool')
  expect(guest).toContain('<i>classic</i>')
  expect(guest).toContain('<em>cool!</em>')
})

test('types: an island names a flag and imports only its type', () => {
  const tone = useFlag<typeof Tone>('view-tone')
  const check: 'warm' | 'cool' | undefined = tone
  // @ts-expect-error not a value of view-tone
  const wrong: 'hot' | undefined = useFlag<typeof Tone>('view-tone')
  expect([check, wrong]).toEqual([undefined, undefined]) // outside a render: nothing shared
})
