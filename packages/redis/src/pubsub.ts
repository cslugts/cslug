import { PubSub, type PubSubHandler } from '@cslug/core'
import { Redis } from './redis'

/**
 * `PubSub` on Redis: `PUBLISH` on the shared connection; one connection of its own for every `SUBSCRIBE` (a
 * subscribed connection can do nothing else), opened on the first subscription and reconnecting on its own.
 * Topics are under the app's prefix (`<prefix>pubsub:<topic>`), so apps sharing a Redis do not hear each other.
 */
export class RedisPubSub extends PubSub {
  private subscriber?: Redis
  private readonly handlers = new Map<string, Set<PubSubHandler>>()

  constructor(private readonly redis: Redis) {
    super()
  }

  private channel(topic: string): string {
    return this.redis.key(`pubsub:${topic}`)
  }

  async publish(topic: string, message: string): Promise<void> {
    await this.redis.send('PUBLISH', [this.channel(topic), message])
  }

  async subscribe(topic: string, handler: PubSubHandler): Promise<() => Promise<void>> {
    const channel = this.channel(topic)
    let set = this.handlers.get(channel)
    if (!set) {
      const handlers = new Set<PubSubHandler>()
      set = handlers
      this.handlers.set(channel, handlers)
      this.subscriber ??= new Redis(this.redis.url, this.redis.prefix, this.redis.options)
      await this.subscriber.client.subscribe(channel, (message: string) => {
        for (const h of [...handlers]) {
          try {
            void Promise.resolve(h(message, topic)).catch(() => {})
          } catch {}
        }
      })
    }
    set.add(handler)
    const handlers = set
    return async () => {
      handlers.delete(handler)
      if (handlers.size || this.handlers.get(channel) !== handlers) return
      this.handlers.delete(channel)
      await this.subscriber?.client.unsubscribe(channel)
    }
  }

  override async close(): Promise<void> {
    this.handlers.clear()
    this.subscriber?.close()
    this.subscriber = undefined
  }
}
