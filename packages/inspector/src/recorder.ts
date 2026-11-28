import {
  type Application,
  Cache,
  currentContext,
  Instrumentation,
  Logger,
  type Observation,
  type ObservationBatch,
  type ObservationKind,
} from '@cslug/core'
import { redact } from './redact'
import type { Entry, InspectorStore } from './store'
import { describeEntry } from './summary'

export type RecorderOptions = {
  /** The kinds to record (default: all). */
  watch?: readonly ObservationKind[]
  /** Request paths not recorded, with everything they did: prefixes, or globs with `*`. */
  ignorePaths?: readonly string[]
  /** More key fragments to redact (on top of `password`, `token`, `secret`, …). */
  redact?: readonly string[]
  slowQueryMs?: number
  slowRequestMs?: number
}

/** Paths never recorded: the inspector itself, the dev live-reload stream, health checks. */
export const IGNORED_PATHS = ['/_inspector', '/__cslug/live', '/health/', '/favicon.ico']
const FLUSH_MS = 250
const FLUSH_AT = 500

const matcher = (patterns: readonly string[]) => {
  const tests = patterns.map((p) => {
    if (!p.includes('*')) return (path: string) => path === p || path.startsWith(p.endsWith('/') ? p : `${p}/`)
    // `**` crosses slashes, `*` stays within one segment
    const segment = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')
    const re = new RegExp(`^${p.split('**').map(segment).join('.*')}$`)
    return (path: string) => re.test(path)
  })
  return (path: string | undefined) => path !== undefined && tests.some((t) => t(path))
}

/**
 * Turns what the packages report (`Instrumentation`) into entries: filtered, redacted, summarised, and written to
 * the store in batches (every 250 ms), so a request never waits on the file. Also records log lines (a log target),
 * cache operations (a `Cache` wrapper), outgoing `fetch` calls and rendered views (`onView`, with @cslug/vue).
 */
export class Recorder {
  private buffer: Entry[] = []
  private stops: (() => void)[] = []
  private timer?: ReturnType<typeof setInterval>
  private readonly watch?: Set<ObservationKind>
  private readonly ignored: (path: string | undefined) => boolean
  private failed = false

  constructor(
    private readonly app: Application,
    readonly store: InspectorStore,
    private readonly options: RecorderOptions = {},
  ) {
    this.watch = options.watch ? new Set(options.watch) : undefined
    this.ignored = matcher([...IGNORED_PATHS, ...(options.ignorePaths ?? [])])
  }

  start(): void {
    const instrumentation = this.app.resolve(Instrumentation)
    this.stops.push(instrumentation.observe((o) => this.record(o)))
    this.recordLogs(instrumentation)
    this.wrapCache(instrumentation)
    this.wrapFetch(instrumentation)
    void this.recordViews(instrumentation)
    this.timer = setInterval(() => this.flush(), FLUSH_MS)
    this.timer.unref?.()
  }

  /** Write what is buffered. */
  flush(): void {
    if (!this.buffer.length) return
    const entries = this.buffer
    this.buffer = []
    try {
      if (!this.store.paused) this.store.insert(entries)
    } catch (error) {
      // never through the logger: its lines are recorded too
      if (!this.failed) process.stderr.write(`inspector: could not write entries: ${(error as Error).message}\n`)
      this.failed = true
    }
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    for (const stop of this.stops.splice(0).reverse()) stop()
    this.flush()
  }

  private record(o: Observation): void {
    if (this.watch && !this.watch.has(o.kind)) return
    if (this.ignored(pathOf(o))) return
    const data = redact(o.data, this.options.redact) as Record<string, unknown>
    const { summary, tags } = describeEntry(o.kind, data, {
      slowQueryMs: this.options.slowQueryMs ?? 100,
      slowRequestMs: this.options.slowRequestMs ?? 1000,
    })
    this.buffer.push({
      id: Bun.randomUUIDv7(),
      kind: o.kind,
      ...(o.requestId ? { batchId: o.requestId } : {}),
      ...(o.originRequestId ? { originId: o.originRequestId } : {}),
      ...(o.traceId ? { traceId: o.traceId } : {}),
      ...(o.userId ? { userId: o.userId } : {}),
      ...(o.role ? { role: o.role } : {}),
      createdAt: o.at,
      summary,
      tags,
      data,
    })
    if (this.buffer.length >= FLUSH_AT) this.flush()
  }

  /** Every log line (debug included), in the batch its line names. */
  private recordLogs(instrumentation: Instrumentation): void {
    let on = true
    this.app.resolve(Logger).addTarget({
      type: 'custom',
      format: 'json',
      level: 'debug',
      write: (line) => {
        if (!on) return
        let fields: Record<string, unknown>
        try {
          fields = JSON.parse(line) as Record<string, unknown>
        } catch {
          return
        }
        const { time: _time, requestId, jobId, originRequestId, traceId, userId, spanId: _span, ...data } = fields
        const batch: ObservationBatch = {}
        if (typeof requestId === 'string') batch.requestId = requestId
        if (typeof jobId === 'string') batch.jobId = jobId
        if (typeof originRequestId === 'string') batch.originRequestId = originRequestId
        if (typeof traceId === 'string') batch.traceId = traceId
        if (userId !== undefined) batch.userId = String(userId)
        instrumentation.report('log', () => data, batch)
      },
    })
    // a logger cannot drop a target: this one goes quiet
    this.stops.push(() => {
      on = false
    })
  }

  /** Cache reads and writes (keys and hit or miss, never values). */
  private wrapCache(instrumentation: Instrumentation): void {
    const cache = this.app.resolve(Cache)
    const report = (operation: string, key: unknown, extra: Record<string, unknown> = {}) =>
      instrumentation.report('cache', () => ({ operation, key, store: cache.constructor.name, ...extra }))
    const wrapped = new Proxy(cache, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target)
        if (typeof value !== 'function') return value
        const fn = value.bind(target) as (...args: unknown[]) => Promise<unknown>
        switch (prop) {
          case 'get':
            return async (key: string) => {
              const v = await fn(key)
              report('get', key, { hit: v !== undefined })
              return v
            }
          case 'has':
            return async (key: string) => {
              const v = await fn(key)
              report('has', key, { hit: v === true })
              return v
            }
          case 'set':
          case 'forget':
          case 'increment':
          case 'decrement':
            return async (key: string, ...rest: unknown[]) => {
              const v = await fn(key, ...rest)
              report(prop, key, prop === 'set' ? { ttl: rest[1] } : {})
              return v
            }
          case 'flush':
            return async () => {
              await fn()
              report('flush', undefined)
            }
          case 'remember':
            return async (key: string, ttl: unknown, compute: () => unknown) => {
              let computed = false
              const v = await fn(key, ttl, () => {
                computed = true
                return compute()
              })
              report('remember', key, { hit: !computed, ttl })
              return v
            }
          default:
            return fn
        }
      },
    })
    this.app.instance(Cache, wrapped)
    this.stops.push(() => {
      this.app.instance(Cache, cache)
    })
  }

  /** Outgoing `fetch` calls: method, URL, status, duration. */
  private wrapFetch(instrumentation: Instrumentation): void {
    const original = globalThis.fetch
    const wrapped = Object.assign(
      async (input: string | URL | Request, init?: RequestInit) => {
        if (!instrumentation.active) return original(input, init)
        const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
        const url = input instanceof Request ? input.url : String(input)
        const started = performance.now()
        const ms = () => Math.round((performance.now() - started) * 10) / 10
        try {
          const res = await original(input, init)
          instrumentation.report('http_client', () => ({
            method,
            url,
            status: res.status,
            ms: ms(),
            requestHeaders: headerRecord(new Headers(init?.headers ?? (input instanceof Request ? input.headers : {}))),
            responseHeaders: headerRecord(res.headers),
          }))
          return res
        } catch (error) {
          instrumentation.report('http_client', () => ({ method, url, ms: ms(), error: (error as Error).message }))
          throw error
        }
      },
      { preconnect: original.preconnect },
    ) as typeof fetch
    globalThis.fetch = wrapped
    this.stops.push(() => {
      if (globalThis.fetch === wrapped) globalThis.fetch = original
    })
  }

  /** Pages rendered with `view()` (when @cslug/vue is installed). */
  private async recordViews(instrumentation: Instrumentation): Promise<void> {
    const vue = await import('@cslug/vue').catch(() => undefined)
    if (!vue?.onView) return
    const off = vue.onView((page, props) =>
      instrumentation.report('view', () => ({
        component:
          (page as { name?: string; __name?: string }).name ?? (page as { __name?: string }).__name ?? 'anonymous',
        file: (page as { __file?: string }).__file,
        props,
      })),
    )
    this.stops.push(off)
  }
}

const headerRecord = (headers: Headers) => {
  const out: Record<string, string> = {}
  headers.forEach((value, name) => {
    out[name] = value
  })
  return out
}

/** The request path an observation belongs to, to drop the inspector's own traffic and other ignored paths. */
function pathOf(o: Observation): string | undefined {
  if ((o.kind === 'request' || o.kind === 'exception') && typeof o.data.path === 'string') return o.data.path
  if (o.kind === 'log' && o.data.msg === 'request' && typeof o.data.path === 'string') return o.data.path
  const http = currentContext()?.http as { request?: { path?: string } } | undefined
  return http?.request?.path
}
