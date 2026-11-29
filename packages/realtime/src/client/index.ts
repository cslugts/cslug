/**
 * @cslug/realtime/client: the browser side, without a framework. `streamPost()` reads a reply streamed as
 * server-sent events (a chat answer); `connect()` joins channels over SSE or a WebSocket, reconnecting and resuming.
 * It imports nothing from the server packages.
 */

/** One server-sent event: `data` parsed as JSON when it is JSON. */
export type StreamEvent = { event: string; id?: string; data: unknown }

/** Server-sent events from a response body (`text/event-stream`). */
export async function* readSse(body: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const onAbort = () => void reader.cancel().catch(() => {})
  signal?.addEventListener('abort', onAbort)
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, '\n')
      let end = buffer.indexOf('\n\n')
      while (end >= 0) {
        const block = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const event = parseBlock(block)
        if (event) yield event
        end = buffer.indexOf('\n\n')
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

function parseBlock(block: string): StreamEvent | undefined {
  let event = 'message'
  let id: string | undefined
  const data: string[] = []
  let any = false
  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue
    const i = line.indexOf(':')
    const field = i < 0 ? line : line.slice(0, i)
    const value = i < 0 ? '' : line.slice(i + 1).replace(/^ /, '')
    if (field === 'event') event = value
    else if (field === 'id') id = value
    else if (field === 'data') {
      data.push(value)
      any = true
    }
  }
  if (!any) return undefined
  const text = data.join('\n')
  let parsed: unknown = text
  try {
    parsed = JSON.parse(text)
  } catch {}
  return { event, ...(id !== undefined ? { id } : {}), data: parsed }
}

/** The page's CSRF token (`<meta name="csrf-token">`, rendered by @cslug/vue), for POSTs. */
function csrfToken(): string | undefined {
  if (typeof document === 'undefined') return undefined
  return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ?? undefined
}

export class StreamError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/**
 * POST `body` as JSON and read the answer as server-sent events (what `EventSource` cannot do): a chat message,
 * then its reply token by token. `signal` stops it; the server's stream ends too.
 */
export async function* streamPost(
  url: string,
  body: unknown,
  options: { signal?: AbortSignal; headers?: Record<string, string>; fetch?: typeof fetch } = {},
): AsyncGenerator<StreamEvent> {
  const token = csrfToken()
  const res = await (options.fetch ?? fetch)(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'text/event-stream',
      ...(token ? { 'x-csrf-token': token } : {}),
      ...options.headers,
    },
    body: JSON.stringify(body),
    signal: options.signal,
    credentials: 'same-origin',
  })
  if (!res.ok || !res.body) {
    let message = `${res.status} ${res.statusText}`
    try {
      const problem = (await res.json()) as { title?: string; detail?: string }
      message = problem.detail ?? problem.title ?? message
    } catch {}
    throw new StreamError(res.status, message)
  }
  yield* readSse(res.body, options.signal)
}

// ── channels ────────────────────────────────────────────────────────────────────────────────────────

/** A message on a channel, as clients receive it. */
export type ChannelMessage = { id?: string; channel: string; event: string; data: unknown; whisper?: boolean }
export type Status = 'connecting' | 'open' | 'closed'
type Handler = (data: unknown, message: ChannelMessage) => void

export type ConnectOptions = {
  /** Where `RealtimeProvider` serves the endpoints (default `/realtime`). */
  url?: string
  /** `sse` (default: plain HTTP, through any proxy) or `ws` (also sends whispers). */
  transport?: 'sse' | 'ws'
  /** Reconnection delays in ms (doubling, with jitter). */
  backoff?: { min?: number; max?: number }
  /** For tests and other runtimes. */
  fetch?: typeof fetch
  WebSocket?: typeof WebSocket
  /** The page's origin, for building absolute URLs (default `location.origin`). */
  origin?: string
}

/** A joined channel: `on(event, fn)` (`'*'` for all), `whisper()` (WebSocket, private channels), `leave()`. */
export class ClientChannel {
  /** @internal */
  readonly handlers = new Map<string, Set<Handler>>()
  /** Whether the server let this client in (`denied` carries the reason). */
  state: 'pending' | 'subscribed' | 'denied' = 'pending'
  reason?: string
  private readonly stateHandlers = new Set<(state: ClientChannel['state'], reason?: string) => void>()

  constructor(
    readonly name: string,
    private readonly client: RealtimeClient,
  ) {}

  on(event: string, handler: Handler): () => void {
    let set = this.handlers.get(event)
    if (!set) {
      set = new Set()
      this.handlers.set(event, set)
    }
    set.add(handler)
    return () => set.delete(handler)
  }

  whisper(event: string, data?: unknown): void {
    this.client.whisper(this.name, event, data)
  }

  /** Called when the server accepts or refuses this channel. */
  onState(handler: (state: ClientChannel['state'], reason?: string) => void): () => void {
    this.stateHandlers.add(handler)
    return () => this.stateHandlers.delete(handler)
  }

  /** @internal */
  setState(state: ClientChannel['state'], reason?: string) {
    this.state = state
    this.reason = reason
    for (const h of [...this.stateHandlers]) h(state, reason)
  }

  leave(): void {
    this.client.leave(this.name)
  }

  /** @internal */
  dispatch(message: ChannelMessage) {
    for (const key of [message.event, '*'])
      for (const h of [...(this.handlers.get(key) ?? [])]) {
        try {
          h(message.data, message)
        } catch (error) {
          console.error(error)
        }
      }
  }
}

/**
 * One connection to the realtime endpoints for all of a page's channels. It reconnects with backoff and resumes
 * from the last message id it saw, so nothing published meanwhile (within the server's history) is missed.
 */
export class RealtimeClient {
  readonly channels = new Map<string, ClientChannel>()
  status: Status = 'connecting'
  private readonly statusHandlers = new Set<(s: Status) => void>()
  private lastId?: string
  private closed = false
  private attempt = 0
  private abort?: AbortController
  private socket?: WebSocket
  private reopen?: ReturnType<typeof setTimeout>

  /** The page is in the back/forward cache: no connection until it comes back. */
  private suspended = false

  constructor(private readonly options: ConnectOptions = {}) {
    // a page kept in the back/forward cache must not keep its stream: over HTTP/1.1 the browser allows six
    // connections per host, and every kept page holds one until the site stops answering; resume when it is shown
    if (typeof addEventListener === 'function') {
      addEventListener('pagehide', this.onPageHide)
      addEventListener('pageshow', this.onPageShow)
    }
  }

  private readonly onPageHide = () => this.suspend()
  private readonly onPageShow = (e: Event) => {
    if ((e as PageTransitionEvent).persisted) this.resume()
  }

  /** Drop the connection while the page is hidden in the back/forward cache (`pagehide`). */
  suspend(): void {
    this.suspended = true
    clearTimeout(this.reopen)
    this.abort?.abort()
    const socket = this.socket
    this.socket = undefined
    socket?.close()
  }

  /** Reconnect after `suspend()`, resuming from the last message received. */
  resume(): void {
    if (!this.suspended) return
    this.suspended = false
    this.schedule()
  }

  private get base(): string {
    const origin = this.options.origin ?? (typeof location !== 'undefined' ? location.origin : 'http://localhost')
    return new URL(this.options.url ?? '/realtime', origin).toString().replace(/\/$/, '')
  }

  /** Join a channel (the connection opens or is updated). */
  channel(name: string): ClientChannel {
    let channel = this.channels.get(name)
    if (!channel) {
      channel = new ClientChannel(name, this)
      this.channels.set(name, channel)
      if (this.options.transport === 'ws' && this.socket?.readyState === 1)
        this.socket.send(JSON.stringify({ type: 'subscribe', channel: name, lastId: this.lastId }))
      else this.schedule()
    }
    return channel
  }

  leave(name: string): void {
    if (!this.channels.delete(name)) return
    if (this.options.transport === 'ws') this.socket?.send(JSON.stringify({ type: 'unsubscribe', channel: name }))
    else this.schedule()
  }

  whisper(channel: string, event: string, data?: unknown): void {
    if (this.options.transport !== 'ws') throw new Error('Whispers need the WebSocket transport (transport: "ws")')
    this.socket?.send(JSON.stringify({ type: 'whisper', channel, event, data }))
  }

  onStatus(handler: (s: Status) => void): () => void {
    this.statusHandlers.add(handler)
    return () => this.statusHandlers.delete(handler)
  }

  close(): void {
    this.closed = true
    if (typeof removeEventListener === 'function') {
      removeEventListener('pagehide', this.onPageHide)
      removeEventListener('pageshow', this.onPageShow)
    }
    clearTimeout(this.reopen)
    this.abort?.abort()
    this.socket?.close()
    this.setStatus('closed')
  }

  private setStatus(status: Status) {
    if (this.status === status) return
    this.status = status
    for (const h of [...this.statusHandlers]) h(status)
  }

  /** Open (or reopen with the new channel set) soon: several `channel()` calls in a row make one request. */
  private schedule(delay = 10) {
    if (this.closed || this.suspended) return
    clearTimeout(this.reopen)
    this.reopen = setTimeout(() => void this.open(), delay)
  }

  private retry() {
    if (this.closed || this.suspended) return
    const min = this.options.backoff?.min ?? 500
    const max = this.options.backoff?.max ?? 15_000
    const delay = Math.min(max, min * 2 ** this.attempt++) * (0.75 + Math.random() * 0.5)
    this.setStatus('connecting')
    this.schedule(delay)
  }

  private handle(frame: { type: string; channel?: string; reason?: string; message?: ChannelMessage }) {
    const channel = frame.channel ? this.channels.get(frame.channel) : undefined
    if (frame.type === 'subscribed' && channel) channel.setState('subscribed')
    else if (frame.type === 'denied' && channel) channel.setState('denied', frame.reason)
    else if (frame.type === 'message' && frame.message) {
      if (frame.message.id && !frame.message.whisper) this.lastId = frame.message.id
      this.channels.get(frame.message.channel)?.dispatch(frame.message)
    }
  }

  private async open() {
    if (this.closed || this.suspended) return
    this.abort?.abort()
    this.socket?.close()
    if (!this.channels.size) return
    if (this.options.transport === 'ws') this.openSocket()
    else await this.openStream()
  }

  private async openStream() {
    const controller = new AbortController()
    this.abort = controller
    const url = new URL(`${this.base}/sse`)
    url.searchParams.set('channels', [...this.channels.keys()].join(','))
    if (this.lastId) url.searchParams.set('lastEventId', this.lastId)
    try {
      const res = await (this.options.fetch ?? fetch)(url, {
        headers: { accept: 'text/event-stream', ...(this.lastId ? { 'last-event-id': this.lastId } : {}) },
        signal: controller.signal,
        credentials: 'same-origin',
      })
      if (!res.ok || !res.body) throw new Error(`status ${res.status}`)
      this.attempt = 0
      this.setStatus('open')
      for await (const e of readSse(res.body, controller.signal)) {
        if (e.event === 'message')
          this.handle({ type: 'message', message: { ...(e.data as ChannelMessage), id: e.id } })
        else this.handle(e.data as { type: string })
      }
    } catch {
      if (controller.signal.aborted) return
    }
    // the stream ended (rotation, a deploy) or failed: come back, resuming from the last id
    if (!controller.signal.aborted) this.retry()
  }

  private openSocket() {
    const Ws = this.options.WebSocket ?? WebSocket
    const socket = new Ws(`${this.base.replace(/^http/, 'ws')}/ws`)
    this.socket = socket
    socket.onopen = () => {
      this.attempt = 0
      this.setStatus('open')
      for (const name of this.channels.keys())
        socket.send(JSON.stringify({ type: 'subscribe', channel: name, lastId: this.lastId }))
    }
    socket.onmessage = (e) => {
      try {
        this.handle(JSON.parse(String(e.data)))
      } catch {}
    }
    socket.onclose = () => {
      if (this.socket === socket) this.retry()
    }
  }
}

/** Connect to the app's realtime endpoints: `const rt = connect(); rt.channel('chats.42').on('message', …)`. */
export function connect(options: ConnectOptions = {}): RealtimeClient {
  return new RealtimeClient(options)
}
