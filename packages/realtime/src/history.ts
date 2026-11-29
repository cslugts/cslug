/** A message on a channel. `id` orders messages ("<ms>-<seq>", as Redis stream ids); `from` marks a whisper's sender. */
export type RealtimeMessage = {
  id: string
  channel: string
  event: string
  data: unknown
  from?: string
  whisper?: boolean
}

/** "<ms>-<seq>" ids compare by time, then sequence. */
export function compareIds(a: string, b: string): number {
  const [am = 0, as = 0] = a.split('-').map(Number)
  const [bm = 0, bs = 0] = b.split('-').map(Number)
  return am - bm || as - bs
}

let lastMs = 0
let seq = 0
/** A new id after every id this process made. */
export function nextId(now = Date.now()): string {
  if (now > lastMs) {
    lastMs = now
    seq = 0
  } else seq++
  return `${lastMs}-${seq}`
}

/** Recent messages per channel, so a client that reconnects gets what it missed (`Last-Event-ID`). */
export abstract class History {
  /** Store a message; its id. */
  abstract append(channel: string, message: { event: string; data: unknown }): Promise<string>
  /** The messages after `lastId`, oldest first. */
  abstract since(channel: string, lastId: string): Promise<RealtimeMessage[]>
}

/** No history: ids only. */
export class NoHistory extends History {
  async append(): Promise<string> {
    return nextId()
  }
  async since(): Promise<RealtimeMessage[]> {
    return []
  }
}

/** In this process: the last `size` messages of each channel, for `ttlMs` (one web process only). */
export class MemoryHistory extends History {
  private readonly channels = new Map<string, { at: number; message: RealtimeMessage }[]>()

  constructor(
    private readonly size = 200,
    private readonly ttlMs = 10 * 60_000,
  ) {
    super()
  }

  async append(channel: string, message: { event: string; data: unknown }): Promise<string> {
    const id = nextId()
    const list = this.channels.get(channel) ?? []
    list.push({ at: Date.now(), message: { id, channel, ...message } })
    if (list.length > this.size) list.splice(0, list.length - this.size)
    this.channels.set(channel, list)
    return id
  }

  async since(channel: string, lastId: string): Promise<RealtimeMessage[]> {
    const fresh = Date.now() - this.ttlMs
    const list = (this.channels.get(channel) ?? []).filter((e) => e.at >= fresh)
    this.channels.set(channel, list)
    return list.filter((e) => compareIds(e.message.id, lastId) > 0).map((e) => e.message)
  }
}

/** The part of `@cslug/redis`'s `Redis` used here (an optional peer). */
export type RedisLike = { key(k: string): string; send(command: string, args?: (string | number)[]): Promise<unknown> }

/** In Redis: a capped stream per channel (`XADD … MAXLEN ~ size`), expiring `ttl` after its last message. */
export class RedisHistory extends History {
  constructor(
    private readonly redis: RedisLike,
    private readonly size = 200,
    private readonly ttlSeconds = 600,
  ) {
    super()
  }

  private key(channel: string) {
    return this.redis.key(`realtime:history:${channel}`)
  }

  async append(channel: string, message: { event: string; data: unknown }): Promise<string> {
    const key = this.key(channel)
    const id = String(await this.redis.send('XADD', [key, 'MAXLEN', '~', this.size, '*', 'm', JSON.stringify(message)]))
    await this.redis.send('EXPIRE', [key, this.ttlSeconds])
    return id
  }

  async since(channel: string, lastId: string): Promise<RealtimeMessage[]> {
    if (!/^\d+-\d+$/.test(lastId)) return []
    const entries = (await this.redis.send('XRANGE', [this.key(channel), `(${lastId}`, '+', 'COUNT', this.size])) as
      | [string, string[]][]
      | null
    return (entries ?? []).map(([id, fields]) => {
      const raw = fields[fields.indexOf('m') + 1] ?? '{}'
      const { event, data } = JSON.parse(raw) as { event: string; data: unknown }
      return { id, channel, event, data }
    })
  }
}
