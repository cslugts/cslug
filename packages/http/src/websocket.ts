import { type Context, currentContext, runInContext } from '@cslug/core'
import type { ServerWebSocket } from 'bun'
import type { HttpContext } from './context'
import { json, type Responsable } from './responses'

/** What a socket's handlers receive: send JSON or text, close, Bun's per-process topics, and your `data`. */
export class WebSocketConnection<D = unknown> {
  constructor(readonly raw: ServerWebSocket<SocketData>) {}

  /** What `websocket(handlers, { data })` gave, typically who is connected. */
  get data(): D {
    return this.raw.data.data as D
  }

  /** Objects are sent as JSON. */
  send(message: unknown): void {
    this.raw.send(typeof message === 'string' || message instanceof Uint8Array ? message : JSON.stringify(message))
  }

  close(code?: number, reason?: string): void {
    this.raw.close(code, reason)
  }

  /** Bun's in-process topics (this web process only; `@cslug/realtime` reaches every process). */
  subscribe(topic: string): void {
    this.raw.subscribe(topic)
  }
  unsubscribe(topic: string): void {
    this.raw.unsubscribe(topic)
  }
  publish(topic: string, message: unknown): void {
    this.raw.publish(topic, typeof message === 'string' ? message : JSON.stringify(message))
  }

  get remoteAddress(): string {
    return this.raw.remoteAddress
  }
}

export type WebSocketHandlers<D = unknown> = {
  open?(socket: WebSocketConnection<D>): unknown
  message?(socket: WebSocketConnection<D>, message: string | Buffer): unknown
  close?(socket: WebSocketConnection<D>, code: number, reason: string): unknown
  drain?(socket: WebSocketConnection<D>): unknown
}

/** @internal What the kernel stores on each Bun socket. */
export type SocketData = {
  handlers: WebSocketHandlers<unknown>
  data: unknown
  context: Context
  connection?: WebSocketConnection<unknown>
}

/** @internal Set by the kernel on a request it can upgrade (served by `listen()`, not in tests). */
export const UPGRADE = Symbol('cslug.upgrade')
/** @internal Responses that stand for "upgraded": the kernel returns nothing to Bun for them. */
export const UPGRADED = new WeakSet<Response>()

type Upgradable = { [UPGRADE]?: (data: SocketData) => boolean }

/**
 * Upgrade this request to a WebSocket: `return websocket({ open, message, close }, { data: { userId } })`. The
 * route's middleware ran first (session, `auth()`, `throttle()`), so a refused request never upgrades. Handlers
 * run in a context of their own (`currentApp()`, the logger, `resolve()`), with the request id and locale.
 * Without a server (`testApp()`), the answer is 426.
 */
export function websocket<D = unknown>(handlers: WebSocketHandlers<D>, options: { data?: D } = {}): Responsable {
  return {
    toResponse(ctx: HttpContext): Response {
      const upgrade = (ctx as unknown as Upgradable)[UPGRADE]
      if (!upgrade || ctx.request.header('upgrade')?.toLowerCase() !== 'websocket')
        return json(
          { title: 'Upgrade Required', status: 426, code: 'http.websocket_required', requestId: ctx.requestId },
          { status: 426, headers: { upgrade: 'websocket' } },
        )
      const current = currentContext()
      const context: Context = {
        ...(current ?? {}),
        app: ctx.app,
        requestId: ctx.requestId,
        locale: ctx.locale,
        http: undefined,
      } as Context
      if (!upgrade({ handlers: handlers as WebSocketHandlers<unknown>, data: options.data, context }))
        return json(
          { title: 'Bad Request', status: 400, code: 'http.websocket_upgrade_failed', requestId: ctx.requestId },
          { status: 400 },
        )
      const res = new Response(null)
      UPGRADED.add(res)
      return res
    },
  }
}

/** @internal Run one handler of a socket in its context (a scope of its own, created on open). */
export async function dispatchSocket(
  raw: ServerWebSocket<SocketData>,
  event: 'open' | 'message' | 'close' | 'drain',
  args: unknown[],
  log: (error: unknown) => void,
): Promise<void> {
  const data = raw.data
  if (event === 'open') {
    data.connection = new WebSocketConnection(raw)
    data.context = { ...data.context, scope: data.context.app?.createScope() } as Context
  }
  const handler = data.handlers[event] as ((...a: unknown[]) => unknown) | undefined
  try {
    if (handler) await runInContext(data.context, () => handler(data.connection, ...args))
  } catch (error) {
    log(error)
  } finally {
    if (event === 'close') await data.context.scope?.dispose()
  }
}
