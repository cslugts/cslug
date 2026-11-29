import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { CslugError, Instrumentation, PubSub, parseDuration, ServiceProvider } from '@cslug/core'
import { HttpKernel, HttpProvider, type Middleware, Router, WEB_MIDDLEWARE } from '@cslug/http'
import { csrf, session } from '@cslug/http/middleware'
import { type ChannelRegistrar, Channels } from './channels'
import { Connection, Hub } from './connection'
import { realtimeRoutes } from './endpoints'
import { History, MemoryHistory, NoHistory, RedisHistory, type RedisLike } from './history'
import { Realtime } from './realtime'

/** `config/realtime.ts`. */
export type RealtimeConfig = {
  /** Where the endpoints are (default `/realtime`: `/realtime/sse`, `/realtime/ws`); false: none (a worker). */
  path?: string | false
  /** Recent messages kept per channel for clients that reconnect (default 200 for 10 minutes); false: none. */
  history?: { size?: number; ttl?: string | number } | false
  /** An SSE stream ends after this long and the browser reconnects (default `1h`). */
  maxConnectionTime?: string | number
  /** SSE heartbeat (ms, default 15000). */
  heartbeat?: number
  limits?: { channels?: number; whispersPerSecond?: number }
}

const importOptional = <M>(name: string): Promise<M> => import(name)
type RedisModule = { Redis: new (...a: never[]) => RedisLike }

/**
 * Realtime channels: binds `Realtime`, `Channels` and the hub; loads `routes/channels.ts`; adds `/realtime/sse` and
 * `/realtime/ws` with the web group's middleware (session, auth), so a channel's authorization knows the user. With
 * `@cslug/redis`, the history is a Redis stream per channel (shared by the web processes).
 */
export class RealtimeProvider extends ServiceProvider {
  static dependsOn = [HttpProvider]
  private history?: History

  private get config(): RealtimeConfig {
    return this.app.config<RealtimeConfig | undefined>('realtime') ?? {}
  }

  register() {
    this.app.singleton(Channels, () => new Channels())
    this.app.singleton(Hub, () => new Hub(() => this.app.resolve(PubSub)))
    this.app.singleton(History, () => this.history ?? new MemoryHistory())
    this.app.singleton(Realtime, (c) => new Realtime(this.app, () => c.resolve(History)))
  }

  async boot() {
    const config = this.config
    const history = config.history
    if (history === false) this.history = new NoHistory()
    else {
      const size = history?.size ?? 200
      const ttl = parseDuration(history?.ttl ?? '10m')
      const redis = await importOptional<RedisModule>('@cslug/redis').catch(() => undefined)
      this.history =
        redis && this.app.has(redis.Redis as never)
          ? new RedisHistory(this.app.resolve(redis.Redis as never) as RedisLike, size, Math.ceil(ttl / 1000))
          : new MemoryHistory(size, ttl)
    }

    const file = join(this.app.rootDir, 'routes/channels.ts')
    if (existsSync(file)) {
      const mod = (await import(file)) as { default?: (c: ChannelRegistrar) => void }
      if (typeof mod.default !== 'function')
        throw new CslugError(
          'realtime.channels_file',
          'routes/channels.ts must `export default defineChannels((c) => { … })`',
        )
      this.app.resolve(Channels).load(mod.default)
    }

    const path = config.path ?? '/realtime'
    if (path === false || !this.app.has(Router)) return
    const limits = {
      channels: config.limits?.channels ?? 50,
      whispersPerSecond: config.limits?.whispersPerSecond ?? 10,
    }
    const deps = {
      hub: this.app.resolve(Hub),
      channels: this.app.resolve(Channels),
      history: () => this.app.resolve(History),
      realtime: this.app.resolve(Realtime),
      instrumentation: this.app.resolve(Instrumentation),
    }
    // the web group's middleware: the session and @cslug/auth's authenticate(), so channels know the user
    const middleware: Middleware[] = [session(), csrf(), ...this.app.tagged<Middleware>(WEB_MIDDLEWARE)]
    this.app.resolve(Router).load(
      realtimeRoutes({
        connect: (user, transport, send) => new Connection(deps, user, transport, send, limits),
        maxConnectionMs: parseDuration(config.maxConnectionTime ?? '1h'),
        heartbeatMs: config.heartbeat ?? 15_000,
        maxChannels: limits.channels,
      }),
      { prefix: path, as: 'realtime', middleware },
    )
    this.app.resolve(HttpKernel).compile()
  }

  async shutdown() {
    await this.app.resolve(Hub).close()
  }
}
