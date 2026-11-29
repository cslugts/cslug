import { afterEach, expect, test } from 'bun:test'
import { HttpKernel, Router, sse } from '@cslug/http'
import { effectScope, nextTick } from 'vue'
import { connect, readSse, StreamError, streamPost } from '../src/client'
import { type Served, serve, until } from './support'

// the composables connect only in a browser (checked when the module loads): a window just while loading them,
// removed at once so other test files in this process (@cslug/vue's server rendering) do not see one
Object.assign(globalThis, { window: globalThis })
const { useChannel, useChat } = await import('../src/vue')
Reflect.deleteProperty(globalThis, 'window')

const opened: Served[] = []
const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c()
  for (const s of opened.splice(0)) await s.stop()
})

/** A served app with a chat route that streams `reply` word by word (and records whether the client left). */
async function chatServer(reply = 'Hello there friend', options: { fail?: boolean; slow?: boolean } = {}) {
  const s = await serve()
  opened.push(s)
  const state = { stopped: false, body: undefined as unknown }
  s.app.resolve(Router).load((r) => {
    r.post('/chat', async ({ request }) => {
      state.body = await request.body()
      return sse(
        (async function* () {
          try {
            for (const word of reply.split(' ')) {
              if (options.slow) await Bun.sleep(100)
              yield JSON.stringify(`${word} `) // what @cslug/ai's sse() sends: a JSON string per token
            }
            if (options.fail) throw new Error('model unavailable')
          } finally {
            state.stopped = true
          }
        })(),
        { done: 'done', heartbeat: false },
      )
    })
  })
  s.app.resolve(HttpKernel).compile()
  return { s, state, url: `http://${s.base}/chat` }
}

test('readSse: events, ids, multi-line data, comments, CRLF; JSON data parsed, the rest kept as text', async () => {
  const text =
    ': ping\r\n\r\nevent: token\r\nid: 1-0\r\ndata: "Hel"\r\n\r\ndata: line one\ndata: line two\n\ndata: {"a":1}\n\n'
  const body = new Response(text).body as ReadableStream<Uint8Array>
  const events = []
  for await (const e of readSse(body)) events.push(e)
  expect(events).toEqual([
    { event: 'token', id: '1-0', data: 'Hel' },
    { event: 'message', data: 'line one\nline two' },
    { event: 'message', data: { a: 1 } },
  ])
})

test('streamPost: posts JSON and yields the streamed events; an error status throws StreamError', async () => {
  const { s, state, url } = await chatServer('Hi you')
  const events = []
  for await (const e of streamPost(url, { message: 'hello' })) events.push(e)
  expect(state.body).toEqual({ message: 'hello' })
  expect(events).toEqual([
    { event: 'message', data: 'Hi ' },
    { event: 'message', data: 'you ' },
    { event: 'done', data: {} },
  ])
  const missing = streamPost(`http://${s.base}/nope`, {})
  await expect(missing.next()).rejects.toBeInstanceOf(StreamError)
})

test('useChat: the reply grows token by token; done ends it; an error event sets error', async () => {
  const { url, state } = await chatServer('Hello there friend')
  const chat = useChat({ url, body: (message) => ({ message, conversation: 'c1' }) })
  chat.input.value = 'Hi!'
  await chat.send()
  expect(state.body).toEqual({ message: 'Hi!', conversation: 'c1' })
  expect(chat.messages.value.map((m) => [m.role, m.content])).toEqual([
    ['user', 'Hi!'],
    ['assistant', 'Hello there friend '],
  ])
  expect([chat.status.value, chat.error.value, chat.input.value]).toEqual(['idle', null, ''])

  const failing = await chatServer('partial', { fail: true })
  const broken = useChat({ url: failing.url })
  await broken.send('x')
  expect([broken.status.value, broken.error.value]).toEqual(['error', 'model unavailable'])
  expect(broken.messages.value[1]?.content).toBe('partial ')
})

test('useChat: stop() aborts the request and the server stops producing', async () => {
  const { url, state } = await chatServer('one two three four five six', { slow: true })
  const scope = effectScope()
  const chat = scope.run(() => useChat({ url })) as ReturnType<typeof useChat>
  const sending = chat.send('go')
  await until(() => (chat.messages.value[1]?.content.length ?? 0) > 0)
  chat.stop()
  await sending
  expect(chat.status.value).toBe('idle')
  await until(() => state.stopped)
  expect(chat.messages.value[1]?.content.split(' ').length).toBeLessThan(6)
  scope.stop()
})

test('connect (SSE): messages per channel; denied channels; resumes after the server rotates the stream', async () => {
  const s = await serve({ config: { maxConnectionTime: 300 } })
  opened.push(s)
  const client = connect({ origin: `http://${s.base}`, backoff: { min: 50, max: 100 } })
  cleanups.push(() => client.close())
  const got: unknown[] = []
  const status = client.channel('status')
  status.on('update', (data) => got.push(data))
  const secret = client.channel('chats.1') // a guest: refused
  const states: string[] = []
  secret.onState((state, reason) => states.push(`${state}:${reason}`))
  await until(() => status.state === 'subscribed' && secret.state === 'denied')
  expect(states).toEqual(['denied:unauthenticated'])

  await s.realtime.channel('status').send('update', { n: 1 })
  await until(() => got.length === 1)
  // the server ends the stream after 300 ms; what is published before the reconnect is replayed, once
  await until(() => client.status === 'connecting', 3000)
  await s.realtime.channel('status').send('update', { n: 2 })
  await until(() => got.length === 2, 3000)
  await s.realtime.channel('status').send('update', { n: 3 })
  await until(() => got.length === 3)
  expect(got).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }])
})

test('connect (WebSocket): subscribe, messages, whispers between two tabs, leave', async () => {
  const s = await serve()
  opened.push(s)
  // the test's stand-in for auth reads ?user= from the request: put it on the socket URL
  const userSocket = class extends WebSocket {
    constructor(u: string | URL) {
      super(`${u}?user=1`)
    }
  } as unknown as typeof WebSocket
  const tab = () => connect({ origin: `http://${s.base}`, transport: 'ws', WebSocket: userSocket })
  const one = tab()
  const two = tab()
  cleanups.push(
    () => one.close(),
    () => two.close(),
  )
  const seen: unknown[] = []
  const typing: unknown[] = []
  const c1 = one.channel('chats.1')
  const c2 = two.channel('chats.1')
  c1.on('message', (d) => seen.push(d))
  c2.on('typing', (d) => typing.push(d))
  await until(() => c1.state === 'subscribed' && c2.state === 'subscribed')
  await s.realtime.channel('chats.1').send('message', { text: 'hi' })
  await until(() => seen.length === 1)
  c1.whisper('typing', { on: true })
  await until(() => typing.length === 1)
  expect(typing).toEqual([{ on: true }])
  c1.leave()
  await Bun.sleep(50)
  await s.realtime.channel('chats.1').send('message', { text: 'after' })
  await Bun.sleep(100)
  expect(seen).toHaveLength(1)
  expect(() => connect({ transport: 'sse' }).whisper('x', 'y')).toThrow('WebSocket')
})

test('useChannel: joins in the browser, last message and denied reason, leaves with its scope', async () => {
  const s = await serve()
  opened.push(s)
  Object.assign(globalThis, { location: { origin: `http://${s.base}` } })
  const scope = effectScope()
  const live = scope.run(() => useChannel('status')) as ReturnType<typeof useChannel>
  const refused = scope.run(() => useChannel('chats.9')) as ReturnType<typeof useChannel>
  const got: unknown[] = []
  live.on('update', (d) => got.push(d))
  await until(() => refused.denied.value !== null)
  expect(refused.denied.value).toBe('unauthenticated')
  await until(() => live.status.value === 'open')
  await Bun.sleep(50)
  await s.realtime.channel('status').send('update', { n: 1 })
  await until(() => got.length === 1)
  await nextTick()
  expect(live.last.value).toMatchObject({ channel: 'status', event: 'update', data: { n: 1 } })
  scope.stop()
  Reflect.deleteProperty(globalThis, 'location')
})

test('a page hidden in the back/forward cache drops its stream (no reconnect); shown again, it resumes from the last id', async () => {
  const requests: { url: URL; signal: AbortSignal }[] = []
  const fetch = (async (input: string | URL, init?: RequestInit) => {
    const signal = init?.signal as AbortSignal
    requests.push({ url: new URL(String(input)), signal })
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('id: 7-0\ndata: {"channel":"news","event":"posted","data":1}\n\n'))
        signal.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')))
      },
    })
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
  }) as typeof globalThis.fetch
  const rt = connect({ fetch, origin: 'http://app.test' })
  cleanups.push(() => rt.close())
  const got: unknown[] = []
  rt.channel('news').on('posted', (data) => got.push(data))
  await until(() => got.length === 1)
  expect(requests).toHaveLength(1)

  dispatchEvent(new Event('pagehide'))
  expect(requests[0]?.signal.aborted).toBe(true)
  await Bun.sleep(700) // longer than the first retry delay: nothing reconnects while hidden
  expect(requests).toHaveLength(1)

  dispatchEvent(new Event('pageshow')) // not from the cache (persisted false): nothing to do
  await Bun.sleep(50)
  expect(requests).toHaveLength(1)
  dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
  await until(() => requests.length === 2)
  expect(requests[1]?.url.searchParams.get('lastEventId')).toBe('7-0')
})
