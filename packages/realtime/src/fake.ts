import type { Application } from '@cslug/core'
import { NoHistory, type RealtimeMessage } from './history'
import { Realtime } from './realtime'

/**
 * `fakes: ['realtime']`: nothing is published; every send is recorded. `t.realtime.assertSent('chats.42', 'token')`.
 */
export class RealtimeFake extends Realtime {
  readonly messages: RealtimeMessage[] = []

  constructor(app: Application) {
    const history = new NoHistory()
    super(app, () => history)
  }

  override async publish(channel: string, event: string, data: unknown): Promise<string> {
    const id = `${this.messages.length + 1}`
    this.messages.push({ id, channel, event, data })
    return id
  }

  /** What was sent on a channel, in order. */
  sent(channel: string, event?: string): RealtimeMessage[] {
    return this.messages.filter((m) => m.channel === channel && (!event || m.event === event))
  }

  /** The `data` of each event of this name on the channel, joined when they are strings (streamed tokens). */
  text(channel: string, event = 'token'): string {
    return this.sent(channel, event)
      .map((m) => (typeof m.data === 'string' ? m.data : JSON.stringify(m.data)))
      .join('')
  }

  assertSent(channel: string, event?: string, match?: (data: unknown) => boolean): void {
    if (!this.sent(channel, event).some((m) => !match || match(m.data)))
      throw new Error(
        `Expected ${event ? `"${event}" ` : 'a message '}on ${channel}, got ${
          this.messages.map((m) => `${m.channel}:${m.event}`).join(', ') || 'nothing'
        }`,
      )
  }

  assertNothingSent(channel?: string): void {
    const found = channel ? this.messages.filter((m) => m.channel === channel) : this.messages
    if (found.length) throw new Error(`Expected nothing sent${channel ? ` on ${channel}` : ''}, got ${found.length}`)
  }
}

/** `fakes: ['realtime']`. */
export function installRealtimeFake(app: Application): RealtimeFake {
  const fake = new RealtimeFake(app)
  app.swap(Realtime, fake)
  return fake
}
