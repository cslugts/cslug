import { Application, Logger, ServiceProvider, token } from '@cslug/core'
import { HttpKernel, HttpProvider, type MiddlewareFn, WEB_MIDDLEWARE } from '@cslug/http'
import { RedisProvider } from '@cslug/redis'
import { Channels, Realtime, RealtimeProvider } from '../src'

const FAKE_AUTH = token<MiddlewareFn>('test.fake-auth')

/** Stands in for @cslug/auth: `?user=7` signs in user 7. */
class FakeAuthProvider extends ServiceProvider {
  register() {
    this.app.singleton(FAKE_AUTH, () => async (ctx, next) => {
      const id = ctx.request.query('user')
      Object.assign(ctx, { auth: { userOrNull: () => (id ? { id } : null) } })
      return next()
    })
    this.app.tag([FAKE_AUTH], WEB_MIDDLEWARE)
  }
}

export type Served = { app: Application; base: string; realtime: Realtime; stop(): Promise<void> }

/** A served app (Bun.serve on a free port) with channels: `status` (public), `chats.:id` (user 1 → chat 1). */
export async function serve(
  options: { redis?: string; prefix?: string; config?: Record<string, unknown> } = {},
): Promise<Served> {
  const app = new Application({
    root: '/nonexistent-cslug-realtime-test',
    configs: {
      app: { env: 'test', key: 'k'.repeat(32), url: 'http://localhost' },
      realtime: { heartbeat: 60_000, ...options.config },
      ...(options.redis
        ? {
            redis: { connections: { default: { url: options.redis } }, prefix: options.prefix },
            cache: { default: 'memory' },
            session: { store: 'memory' },
          }
        : {}),
    },
  })
  app.useProviders([FakeAuthProvider, ...(options.redis ? [RedisProvider] : []), HttpProvider, RealtimeProvider])
  app.singleton(Logger, () => Logger.null())
  await app.start()
  app.resolve(Channels).load((c) => {
    c.public('status')
    c.private('chats.:id', (user, { id }) => String(user.id) === id)
  })
  const server = app.resolve(HttpKernel).listen({ port: 0, hostname: '127.0.0.1' })
  return {
    app,
    base: `127.0.0.1:${server.port}`,
    realtime: app.resolve(Realtime),
    async stop() {
      await app.resolve(HttpKernel).stop(200)
      await app.shutdown()
    },
  }
}

export type SseFrame = { event: string; id?: string; data: Record<string, unknown> }

/** An SSE client: the frames received so far, `until()` to wait for some, `close()`. */
export async function sseClient(url: string, headers: Record<string, string> = {}) {
  const controller = new AbortController()
  const res = await fetch(url, { headers, signal: controller.signal })
  const frames: SseFrame[] = []
  let ended = false
  void (async () => {
    const reader = (res.body as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let i = buffer.indexOf('\n\n')
        while (i >= 0) {
          const block = buffer.slice(0, i)
          buffer = buffer.slice(i + 2)
          const frame: SseFrame = { event: 'message', data: {} }
          let data = ''
          for (const line of block.split('\n')) {
            if (line.startsWith('event: ')) frame.event = line.slice(7)
            else if (line.startsWith('id: ')) frame.id = line.slice(4)
            else if (line.startsWith('data: ')) data += line.slice(6)
          }
          if (data) {
            frame.data = JSON.parse(data)
            frames.push(frame)
          }
          i = buffer.indexOf('\n\n')
        }
      }
    } catch {}
    ended = true
  })()
  return {
    res,
    frames,
    get ended() {
      return ended
    },
    messages: () => frames.filter((f) => f.event === 'message').map((f) => f.data),
    until: (check: () => boolean, ms = 2000) => until(check, ms),
    close: () => controller.abort(),
  }
}

/** A WebSocket client: JSON frames received, `send()`, `close()`. */
export async function wsClient(url: string) {
  const ws = new WebSocket(url)
  const frames: Record<string, unknown>[] = []
  ws.onmessage = (e) => frames.push(JSON.parse(String(e.data)))
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = () => reject(new Error('could not connect'))
  })
  return {
    ws,
    frames,
    send: (msg: unknown) => ws.send(JSON.stringify(msg)),
    messages: () => frames.filter((f) => f.type === 'message').map((f) => f.message as Record<string, unknown>),
    close: () => ws.close(),
  }
}

export async function until(check: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out waiting')
    await Bun.sleep(5)
  }
}
