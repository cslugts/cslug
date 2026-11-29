import { type Application, CslugError, Instrumentation, PubSub } from '@cslug/core'
import { CHANNEL_NAME } from './channels'
import { type History, nextId, type RealtimeMessage } from './history'

export const topicOf = (channel: string) => `realtime:${channel}`

/** Publishing to one channel: `realtime.channel('chats.42').send('message', { text })`. */
export class ChannelPublisher {
  constructor(
    private readonly realtime: Realtime,
    readonly name: string,
  ) {}

  /** Send one event to everyone on the channel, in every process. Its id (for resuming). */
  send(event: string, data?: unknown): Promise<string> {
    return this.realtime.publish(this.name, event, data)
  }

  /**
   * Send each item of `source` as an event (`token` by default), then `done` (or a `error` event with `{ message }`
   * when it fails, and the error is thrown again). An AI run in a job reaches the browser this way:
   * `await realtime.channel(`chats.${id}`).stream(agent.stream({ input }))`.
   */
  async stream(
    source: AsyncIterable<unknown>,
    options: { event?: string; done?: string | false; doneData?: unknown } = {},
  ): Promise<number> {
    let count = 0
    try {
      for await (const item of source) {
        await this.send(options.event ?? 'token', item)
        count++
      }
    } catch (error) {
      await this.send('error', { message: error instanceof Error ? error.message : String(error) })
      throw error
    }
    if (options.done !== false) await this.send(options.done ?? 'done', options.doneData ?? {})
    return count
  }
}

/**
 * Channels for browsers: `channel(name).send(event, data)` from any process (a web request, a job, a scheduled
 * task). Messages go through core's `PubSub` (Redis across processes) to the web processes, which hand them to the
 * subscribed connections; recent ones are kept for clients that reconnect.
 */
export class Realtime {
  constructor(
    protected readonly app: Application,
    private readonly history: () => History,
  ) {}

  channel(name: string): ChannelPublisher {
    if (!CHANNEL_NAME.test(name))
      throw new CslugError('realtime.invalid_channel', `"${name}" is not a channel name (letters, digits, _-.:=@)`)
    return new ChannelPublisher(this, name)
  }

  /** @internal Store (unless a whisper) and publish one message. */
  async publish(channel: string, event: string, data: unknown, options: { from?: string; whisper?: boolean } = {}) {
    const id = options.whisper ? nextId() : await this.history().append(channel, { event, data })
    const message: RealtimeMessage = { id, channel, event, data, ...options }
    await this.app.resolve(PubSub).publish(topicOf(channel), JSON.stringify(message))
    this.app.resolve(Instrumentation).report('realtime', () => ({
      operation: options.whisper ? 'whisper' : 'publish',
      channel,
      event,
      data,
    }))
    return id
  }
}
