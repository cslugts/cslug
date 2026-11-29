import { type HttpContext, type RouteRegistrar, SseEvent, sse, websocket } from '@cslug/http'
import type { RealtimeUser } from './channels'
import type { Connection, Outgoing } from './connection'

/** What the endpoints need (`RealtimeProvider` builds it). */
export type EndpointDeps = {
  connect(user: RealtimeUser | null, transport: 'sse' | 'ws', send: (out: Outgoing) => void): Connection
  maxConnectionMs: number
  heartbeatMs: number
  maxChannels: number
}

/** The signed-in user, when @cslug/auth ran on the route (`ctx.auth`, typed locally: auth is optional). */
const userOf = (ctx: HttpContext): RealtimeUser | null =>
  (ctx as unknown as { auth?: { userOrNull(): RealtimeUser | null } }).auth?.userOrNull() ?? null

/** A push queue read as an async iterable; `return()` (the client left) runs `onClose`. */
class Queue<T> implements AsyncIterable<T> {
  private items: T[] = []
  private waiting?: (r: IteratorResult<T>) => void
  private ended = false

  constructor(private readonly onClose: () => unknown) {}

  push(item: T) {
    if (this.ended) return
    if (this.waiting) {
      const w = this.waiting
      this.waiting = undefined
      w({ value: item, done: false })
    } else this.items.push(item)
  }

  end() {
    if (this.ended) return
    this.ended = true
    void this.onClose()
    this.waiting?.({ value: undefined, done: true })
    this.waiting = undefined
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        const item = this.items.shift()
        if (item !== undefined) return Promise.resolve({ value: item, done: false })
        if (this.ended) return Promise.resolve({ value: undefined, done: true })
        return new Promise((resolve) => {
          this.waiting = resolve
        })
      },
      return: async () => {
        this.end()
        return { value: undefined, done: true }
      },
    }
  }
}

const toSse = (out: Outgoing): SseEvent =>
  out.type === 'message'
    ? new SseEvent({
        event: 'message',
        // whispers carry no id: they are not stored, so a reconnect must not resume from one
        ...(out.message.whisper ? {} : { id: out.message.id }),
        data: { channel: out.message.channel, event: out.message.event, data: out.message.data },
      })
    : new SseEvent({ event: out.type, data: out })

/** `GET <path>/sse?channels=a,b` and `GET <path>/ws`. */
export function realtimeRoutes(deps: EndpointDeps) {
  return (r: RouteRegistrar) => {
    r.get('/sse', async (ctx) => {
      const names = [...new Set((ctx.request.query('channels') ?? '').split(',').filter(Boolean))]
      let connection: Connection | undefined
      const queue = new Queue<SseEvent>(() => connection?.close())
      connection = deps.connect(userOf(ctx), 'sse', (out) => queue.push(toSse(out)))
      queue.push(new SseEvent({ retry: 2000, event: 'connected', data: { id: connection.id } }))
      const lastId = ctx.request.lastEventId()
      for (const name of names) await connection.subscribe(name, lastId)
      // rotate long-lived streams (proxies, deploys): the browser reconnects with Last-Event-ID
      const rotate = setTimeout(() => queue.end(), deps.maxConnectionMs)
      rotate.unref?.()
      return sse(queue, { heartbeat: deps.heartbeatMs })
    }).name('stream')

    r.get('/ws', (ctx) => {
      type Data = { user: RealtimeUser | null; connection?: Connection }
      return websocket<Data>(
        {
          open(socket) {
            socket.data.connection = deps.connect(socket.data.user, 'ws', (out) => socket.send(out))
            socket.send({ type: 'connected', id: socket.data.connection.id })
          },
          async message(socket, raw) {
            const connection = socket.data.connection
            if (!connection) return
            let msg: { type?: string; channel?: string; lastId?: string; event?: string; data?: unknown }
            try {
              msg = JSON.parse(String(raw))
            } catch {
              socket.send({ type: 'error', reason: 'invalid_json' })
              return
            }
            if (msg.type === 'ping') socket.send({ type: 'pong' })
            else if (msg.type === 'subscribe' && msg.channel) await connection.subscribe(msg.channel, msg.lastId)
            else if (msg.type === 'unsubscribe' && msg.channel) await connection.unsubscribe(msg.channel)
            else if (msg.type === 'whisper' && msg.channel && msg.event)
              await connection.whisper(msg.channel, msg.event, msg.data)
            else socket.send({ type: 'error', reason: 'unknown_message' })
          },
          async close(socket) {
            await socket.data.connection?.close()
          },
        },
        { data: { user: userOf(ctx) } },
      )
    }).name('socket')
  }
}
