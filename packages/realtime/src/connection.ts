import type { Instrumentation, PubSub } from '@cslug/core'
import type { Channels, RealtimeUser } from './channels'
import { ClientSubscribed, ClientUnsubscribed } from './events'
import { compareIds, type History, type RealtimeMessage } from './history'
import { type Realtime, topicOf } from './realtime'

type Listener = (message: RealtimeMessage) => void

/**
 * This process's subscriptions: one `PubSub` subscription per channel that has local listeners, shared by them,
 * removed with the last one.
 */
export class Hub {
  private readonly channels = new Map<string, { listeners: Set<Listener>; off: Promise<() => Promise<void>> }>()

  constructor(private readonly pubsub: () => PubSub) {}

  /** Listen to a channel; resolves once the subscription is active. Returns the leave function. */
  async join(channel: string, listener: Listener): Promise<() => Promise<void>> {
    let entry = this.channels.get(channel)
    if (!entry) {
      const listeners = new Set<Listener>()
      const off = this.pubsub().subscribe(topicOf(channel), (raw) => {
        let message: RealtimeMessage
        try {
          message = JSON.parse(raw) as RealtimeMessage
        } catch {
          return
        }
        for (const l of [...listeners]) l(message)
      })
      entry = { listeners, off }
      this.channels.set(channel, entry)
    }
    entry.listeners.add(listener)
    const joined = entry
    await joined.off
    return async () => {
      joined.listeners.delete(listener)
      if (joined.listeners.size || this.channels.get(channel) !== joined) return
      this.channels.delete(channel)
      await (await joined.off)()
    }
  }

  /** Channels with listeners in this process. */
  get size(): number {
    return this.channels.size
  }

  async close(): Promise<void> {
    const all = [...this.channels.values()]
    this.channels.clear()
    for (const e of all) await (await e.off)().catch(() => {})
  }
}

/** What a connection sends its client. */
export type Outgoing =
  | { type: 'message'; message: RealtimeMessage }
  | { type: 'subscribed'; channel: string }
  | { type: 'unsubscribed'; channel: string }
  | { type: 'denied'; channel: string; reason: string }
  | { type: 'error'; reason: string }

export type ConnectionLimits = { channels: number; whispersPerSecond: number }

/** One client (an SSE stream or a socket): its channels, authorized, with replay and live messages in order. */
export class Connection {
  readonly id = Bun.randomUUIDv7()
  private readonly joined = new Map<string, { leave: () => Promise<void>; private: boolean }>()
  private whispers: number[] = []
  private closed = false

  constructor(
    private readonly deps: {
      hub: Hub
      channels: Channels
      history: () => History
      realtime: Realtime
      instrumentation: Instrumentation
    },
    readonly user: RealtimeUser | null,
    readonly transport: 'sse' | 'ws',
    private readonly send: (out: Outgoing) => void,
    private readonly limits: ConnectionLimits,
  ) {}

  get channels(): string[] {
    return [...this.joined.keys()]
  }

  private get userId(): string | null {
    return this.user ? String(this.user.id) : null
  }

  /** Join a channel if allowed; replay what came after `lastId`, then live messages (none twice, in order). */
  async subscribe(channel: string, lastId?: string): Promise<boolean> {
    if (this.closed || this.joined.has(channel)) return this.joined.has(channel)
    if (this.joined.size >= this.limits.channels) {
      this.send({ type: 'denied', channel, reason: 'too_many_channels' })
      return false
    }
    const auth = await this.deps.channels.authorize(channel, this.user)
    this.deps.instrumentation.report('realtime', () => ({
      operation: 'subscribe',
      channel,
      transport: this.transport,
      denied: !auth.allowed,
      ...(auth.allowed ? {} : { reason: auth.reason }),
    }))
    if (!auth.allowed) {
      this.send({ type: 'denied', channel, reason: auth.reason })
      return false
    }
    // live messages wait while the history is replayed, then only those after it go out
    let replaying = true
    const buffered: RealtimeMessage[] = []
    let last = lastId
    const deliver = (message: RealtimeMessage) => {
      if (message.from === this.id) return // a whisper is for the others
      if (last && !message.whisper && compareIds(message.id, last) <= 0) return
      if (!message.whisper) last = message.id
      this.send({ type: 'message', message })
    }
    const leave = await this.deps.hub.join(channel, (message) => {
      if (replaying) buffered.push(message)
      else deliver(message)
    })
    if (this.closed) {
      await leave()
      return false
    }
    this.joined.set(channel, { leave, private: auth.private })
    this.send({ type: 'subscribed', channel })
    if (lastId) for (const message of await this.deps.history().since(channel, lastId)) deliver(message)
    replaying = false
    for (const message of buffered) deliver(message)
    await ClientSubscribed.emit({ channel, userId: this.userId, connectionId: this.id, transport: this.transport })
    return true
  }

  async unsubscribe(channel: string): Promise<void> {
    const entry = this.joined.get(channel)
    if (!entry) return
    this.joined.delete(channel)
    await entry.leave()
    this.send({ type: 'unsubscribed', channel })
    await ClientUnsubscribed.emit({ channel, userId: this.userId, connectionId: this.id, transport: this.transport })
  }

  /**
   * A client event (typing…) for the channel's other subscribers: only on a private channel this connection joined,
   * at most `whispersPerSecond`, never stored.
   */
  async whisper(channel: string, event: string, data: unknown): Promise<void> {
    const entry = this.joined.get(channel)
    if (!entry?.private) {
      this.send({ type: 'error', reason: 'whisper_not_allowed' })
      return
    }
    const now = Date.now()
    this.whispers = this.whispers.filter((t) => now - t < 1000)
    if (this.whispers.length >= this.limits.whispersPerSecond) {
      this.send({ type: 'error', reason: 'too_many_whispers' })
      return
    }
    this.whispers.push(now)
    await this.deps.realtime.publish(channel, event, data, { from: this.id, whisper: true })
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    for (const [channel, entry] of [...this.joined]) {
      this.joined.delete(channel)
      await entry.leave()
      await ClientUnsubscribed.emit({ channel, userId: this.userId, connectionId: this.id, transport: this.transport })
    }
  }
}
