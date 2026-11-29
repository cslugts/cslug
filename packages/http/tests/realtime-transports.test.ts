import { afterEach, expect, test } from 'bun:test'
import { type Application, currentContext, Logger, UnauthorizedError } from '@cslug/core'
import { formatSse, HttpKernel, Router, sse, sseEvent, websocket } from '../src'
import { httpApp } from './support'

let app: Application | undefined
afterEach(async () => {
  await app?.resolve(HttpKernel).stop(100)
  await app?.shutdown()
  app = undefined
})

test('formatSse: strings as they are, objects as JSON, event / id / retry fields, multi-line data', () => {
  expect(formatSse('hi')).toBe('data: hi\n\n')
  expect(formatSse({ a: 1 })).toBe('data: {"a":1}\n\n')
  expect(formatSse(sseEvent({ event: 'token', data: 'Hel', id: '7', retry: 2000 }))).toBe(
    'event: token\nid: 7\nretry: 2000\ndata: Hel\n\n',
  )
  expect(formatSse('line one\nline two')).toBe('data: line one\ndata: line two\n\n')
})

test('sse(): headers, a done event, an error event, and the request context while the source runs', async () => {
  const h = await httpApp((r) => {
    r.get('/stream', () =>
      sse(
        (async function* () {
          yield 'a'
          yield sseEvent({ event: 'who', data: { requestId: currentContext()?.requestId } })
        })(),
        { done: 'done', heartbeat: false },
      ),
    )
    r.get('/fail', () =>
      sse(
        (async function* () {
          yield 'a'
          throw new Error('model unavailable')
        })(),
        { heartbeat: false },
      ),
    )
  })
  app = h.app
  const res = await h.call('/stream', { headers: { 'x-request-id': 'req-42' } })
  expect(res.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
  expect(res.headers.get('cache-control')).toBe('no-cache')
  expect(res.headers.get('x-accel-buffering')).toBe('no')
  expect(await res.text()).toBe('data: a\n\nevent: who\ndata: {"requestId":"req-42"}\n\nevent: done\ndata: {}\n\n')
  expect(await (await h.call('/fail')).text()).toBe(
    'data: a\n\nevent: error\ndata: {"message":"model unavailable"}\n\n',
  )
})

test('sse(): a heartbeat comment while idle; when the client goes away the source is closed', async () => {
  let closed = false
  // waiting for its next item (a subscription, a model between tokens): return() is what the client's leaving calls
  const waiting: AsyncIterable<string> = {
    [Symbol.asyncIterator]() {
      let sent = false
      return {
        next: () => {
          if (sent) return new Promise<IteratorResult<string>>(() => {})
          sent = true
          return Promise.resolve({ value: 'first', done: false })
        },
        return: async () => {
          closed = true
          return { value: undefined, done: true }
        },
      }
    },
  }
  const h = await httpApp((r) => {
    r.get('/idle', () => sse(waiting, { heartbeat: 20 }))
  })
  app = h.app
  const res = await h.call('/idle')
  const reader = (res.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let text = ''
  while (!text.includes(': ping')) text += decoder.decode((await reader.read()).value)
  expect(text).toStartWith('data: first\n\n')
  await reader.cancel()
  await Bun.sleep(10)
  expect(closed).toBe(true)
})

test('lastEventId(): the Last-Event-ID header, else ?lastEventId=', async () => {
  const h = await httpApp((r) => {
    r.get('/resume', ({ request }) => ({ id: request.lastEventId() ?? null }))
  })
  app = h.app
  expect(await (await h.call('/resume', { headers: { 'last-event-id': '41' } })).json()).toEqual({ id: '41' })
  expect(await (await h.call('/resume?lastEventId=9')).json()).toEqual({ id: '9' })
  expect(await (await h.call('/resume')).json()).toEqual({ id: null })
})

/** A served app (a real Bun.serve on a free port) with a WebSocket route behind a middleware. */
async function served() {
  const events: string[] = []
  const h = await httpApp((r) => {
    r.get('/ws', ({ request }) =>
      websocket(
        {
          open(socket) {
            events.push(`open:${socket.data.user}:${currentContext()?.requestId}`)
            socket.send({ hello: socket.data.user })
          },
          message(socket, message) {
            events.push(`message:${message}`)
            if (message === 'boom') throw new Error('handler failed')
            socket.send(`echo:${message}`)
          },
          close(_socket, code) {
            events.push(`close:${code}`)
          },
        },
        { data: { user: request.header('x-user') ?? request.query('user') } },
      ),
    ).middleware(async (ctx, next) => {
      // stands in for auth(): a refused request never upgrades
      if (!ctx.request.query('user')) throw new UnauthorizedError()
      return next()
    })
  })
  app = h.app
  app.singleton(Logger, () => Logger.null())
  const server = h.kernel.listen({ port: 0, hostname: '127.0.0.1' })
  return { h, events, url: `ws://127.0.0.1:${server.port}/ws`, http: `http://127.0.0.1:${server.port}/ws` }
}

const open = (url: string) =>
  new Promise<{ ws: WebSocket; messages: string[]; closed: Promise<{ code: number; reason: string }> }>(
    (resolve, reject) => {
      const ws = new WebSocket(url)
      const messages: string[] = []
      let onClose: (e: { code: number; reason: string }) => void = () => {}
      const closed = new Promise<{ code: number; reason: string }>((r) => {
        onClose = r
      })
      ws.onmessage = (e) => messages.push(String(e.data))
      ws.onclose = (e) => onClose({ code: e.code, reason: e.reason })
      ws.onopen = () => resolve({ ws, messages, closed })
      ws.onerror = () => reject(new Error('could not connect'))
    },
  )

const until = async (check: () => boolean, ms = 2000) => {
  const end = Date.now() + ms
  while (!check() && Date.now() < end) await Bun.sleep(5)
}

test('websocket(): upgraded after the route middleware; handlers run in context; a failing handler is logged', async () => {
  const { events, url } = await served()
  const { ws, messages } = await open(`${url}?user=ada`)
  await until(() => messages.length >= 1)
  expect(JSON.parse(messages[0] as string)).toEqual({ hello: 'ada' })
  ws.send('ping')
  ws.send('boom')
  ws.send('still here')
  await until(() => messages.length >= 3)
  expect(messages.slice(1)).toEqual(['echo:ping', 'echo:still here'])
  ws.close(1000)
  await until(() => events.some((e) => e.startsWith('close')))
  expect(events[0]).toMatch(/^open:ada:.+/)
  expect(events).toContain('close:1000')
})

test('websocket(): a request refused by middleware stays HTTP (401); a plain GET gets 426', async () => {
  const { http, url } = await served()
  expect((await fetch(http, { headers: { upgrade: 'websocket', connection: 'upgrade' } })).status).toBe(401)
  expect((await fetch(`${http}?user=ada`)).status).toBe(426)
  await expect(open(url)).rejects.toThrow('could not connect')
})

test('stop(): open sockets are closed (1001, going away) and server-sent event streams end', async () => {
  const { h, url } = await served()
  const { closed } = await open(`${url}?user=ada`)
  h.app.resolve(Router).load((r) => {
    r.get('/events', () =>
      sse(
        (async function* () {
          yield 'x'
          await new Promise(() => {})
        })(),
        { heartbeat: false },
      ),
    )
  })
  h.kernel.compile()
  const res = await fetch(`${url.replace('ws:', 'http:').replace('/ws', '/events')}`)
  const body = res.text()
  const started = Date.now()
  await h.kernel.stop(5000)
  // Bun's client reports 1001 as 1000; the reason is what the server sent (Node's client sees 1001)
  expect((await closed).reason).toBe('Server shutting down')
  expect(await body).toBe('data: x\n\n') // the stream ended instead of holding the shutdown
  expect(Date.now() - started).toBeLessThan(3000) // not the 5 s timeout
  app = undefined
})

test('under testApp-style handle() (no server), a WebSocket route answers 426', async () => {
  const h = await httpApp((r) => {
    r.get('/ws', () => websocket({}))
  })
  app = h.app
  const res = await h.call('/ws', { headers: { upgrade: 'websocket' } })
  expect(res.status).toBe(426)
  expect(res.headers.get('upgrade')).toBe('websocket')
})
