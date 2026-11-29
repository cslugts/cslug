/**
 * @cslug/realtime/vue: `useChat()` for a chatbot (POST a message, stream the reply) and `useChannel()` for pushes.
 * Both are safe to call during server rendering: they connect only in the browser, and clean up with their
 * component (or effect scope).
 */
import { getCurrentScope, onScopeDispose, type Ref, ref, shallowRef } from 'vue'
import {
  type ChannelMessage,
  type ConnectOptions,
  connect,
  type RealtimeClient,
  type Status,
  streamPost,
} from './client'

const inBrowser = typeof window !== 'undefined'

// ── useChat ─────────────────────────────────────────────────────────────────────────────────────────

export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string }

export type UseChatOptions = {
  /** The route that answers with server-sent events (`return sse(agent.stream({ input }))`). */
  url: string
  /** Messages already there (a conversation loaded with the page). */
  initial?: ChatMessage[]
  /** The JSON posted for a message (default `{ message }`): add a conversation id, options… */
  body?: (message: string, messages: ChatMessage[]) => unknown
  /** For tests and other runtimes. */
  fetch?: typeof fetch
}

let n = 0
const newId = () => `m${Date.now().toString(36)}${(n++).toString(36)}`

/**
 * A chat: `send()` posts the input and appends the reply as it streams (`data` tokens; `done` ends it; `error`
 * sets `error`). `stop()` aborts the request, which ends the stream on the server (the model run stops too).
 */
export function useChat(options: UseChatOptions) {
  const messages: Ref<ChatMessage[]> = ref([...(options.initial ?? [])])
  const input = ref('')
  const status = ref<'idle' | 'streaming' | 'error'>('idle')
  const error = ref<string | null>(null)
  let controller: AbortController | undefined

  async function send(text?: string): Promise<void> {
    const content = (text ?? input.value).trim()
    if (!content || status.value === 'streaming') return
    input.value = ''
    error.value = null
    messages.value.push({ id: newId(), role: 'user', content })
    const reply: ChatMessage = { id: newId(), role: 'assistant', content: '' }
    messages.value.push(reply)
    // the reactive copy, so appending tokens updates the view
    const live = messages.value[messages.value.length - 1] as ChatMessage
    const body = options.body ? options.body(content, messages.value.slice(0, -1)) : { message: content }
    controller = new AbortController()
    status.value = 'streaming'
    try {
      for await (const e of streamPost(options.url, body, { signal: controller.signal, fetch: options.fetch })) {
        if (e.event === 'error') {
          error.value = String((e.data as { message?: string })?.message ?? 'The reply failed')
          status.value = 'error'
          return
        }
        if (e.event === 'done') break
        if (e.event === 'message' || e.event === 'token')
          live.content += typeof e.data === 'string' ? e.data : JSON.stringify(e.data)
      }
      status.value = 'idle'
    } catch (err) {
      if (controller.signal.aborted) {
        status.value = 'idle'
        return
      }
      error.value = err instanceof Error ? err.message : String(err)
      status.value = 'error'
    } finally {
      controller = undefined
    }
  }

  function stop(): void {
    controller?.abort()
  }

  if (getCurrentScope()) onScopeDispose(stop)
  return { messages, input, status, error, send, stop }
}

// ── useChannel ──────────────────────────────────────────────────────────────────────────────────────

const clients = new Map<string, RealtimeClient>()

/** The page's shared client for these options (one connection per transport and URL). */
export function sharedClient(options: ConnectOptions = {}): RealtimeClient {
  const key = `${options.transport ?? 'sse'} ${options.url ?? '/realtime'}`
  let client = clients.get(key)
  if (!client) {
    client = connect(options)
    clients.set(key, client)
  }
  return client
}

/**
 * Join a channel for as long as the component lives: `const chat = useChannel(`chats.${id}`)`, then
 * `chat.on('message', (data) => …)`. `last` is the latest message; `status` the connection's; `denied` the reason
 * when the server refused this channel.
 */
export function useChannel(name: string, options: ConnectOptions = {}) {
  const status = ref<Status>('connecting')
  const last = shallowRef<ChannelMessage | null>(null)
  const denied = ref<string | null>(null)
  const offs: (() => void)[] = []
  let channel: ReturnType<RealtimeClient['channel']> | undefined

  if (inBrowser) {
    const client = sharedClient(options)
    channel = client.channel(name)
    status.value = client.status
    offs.push(
      client.onStatus((s) => {
        status.value = s
      }),
    )
    offs.push(
      channel.on('*', (_data, message) => {
        last.value = message
      }),
    )
    offs.push(
      channel.onState((state, reason) => {
        denied.value = state === 'denied' ? (reason ?? 'denied') : null
      }),
    )
  }

  function on(event: string, handler: (data: unknown, message: ChannelMessage) => void): () => void {
    if (!channel) return () => {} // server rendering: nothing to listen to
    const off = channel.on(event, handler)
    offs.push(off)
    return off
  }

  function whisper(event: string, data?: unknown): void {
    channel?.whisper(event, data)
  }

  if (getCurrentScope())
    onScopeDispose(() => {
      for (const off of offs) off()
      channel?.leave()
    })
  return { status, last, denied, on, whisper }
}
