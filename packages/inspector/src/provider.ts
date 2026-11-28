import { isAbsolute, join } from 'node:path'
import {
  type Application,
  Command,
  type Duration,
  flag,
  type ObservationKind,
  parseDuration,
  ServiceProvider,
} from '@cslug/core'
import { Router } from '@cslug/http'
import { Recorder } from './recorder'
import { inspectorRoutes } from './routes'
import { InspectorStore } from './store'

export type InspectorConfig = {
  /** Only ever on with `APP_ENV=development`; false turns it off there too. */
  enabled?: boolean
  /** Where the dashboard is served (default `/_inspector`). */
  path?: string
  /** The SQLite file, relative to the app (default `.cslug/inspector.sqlite`, git-ignored). */
  file?: string
  /** The kinds to record (default: all). */
  watch?: ObservationKind[]
  /** Request paths not recorded, with everything they did: prefixes (`/assets`) or globs (`/api/*\/ping`). */
  ignore?: { paths?: string[] }
  /** More key fragments whose values are never stored (on top of `password`, `token`, `secret`, `cookie`, …). */
  redact?: string[]
  /** How long entries are kept (default `24h`). */
  keep?: Duration
  /** At most this many entries (default 20 000). */
  maxEntries?: number
  /** A query slower than this is tagged `slow` (default 100). */
  slowQueryMs?: number
  /** A request slower than this is tagged `slow` (default 1000). */
  slowRequestMs?: number
}

/**
 * Whether the inspector runs: only with `APP_ENV=development` (never in test, staging or production, whatever the
 * config says), unless `inspector.enabled` is false.
 */
export function inspectorEnabled(app: Application): boolean {
  return app.config('app.env') === 'development' && app.config('inspector.enabled') !== false
}

const config = (app: Application) => app.config<InspectorConfig | undefined>('inspector') ?? {}

/** The store for this app (`inspector.file`). */
export function openStore(app: Application): InspectorStore {
  const file = config(app).file ?? '.cslug/inspector.sqlite'
  return new InspectorStore(isAbsolute(file) ? file : join(app.rootDir, file))
}

/** Remove entries past `inspector.keep` and beyond `inspector.maxEntries`. */
export function pruneStore(app: Application, store: InspectorStore, now = Date.now()): number {
  const c = config(app)
  return store.prune(now - parseDuration(c.keep ?? '24h'), c.maxEntries ?? 20_000)
}

const HOUR = 3_600_000

/**
 * The inspector: records what the app does (requests, exceptions, queries, logs, events, jobs, schedules, mail,
 * notifications, cache, outgoing HTTP, views, AI runs) in `.cslug/inspector.sqlite`. In any environment but
 * development it does nothing at all: nothing is observed, no file is opened.
 */
export class InspectorProvider extends ServiceProvider {
  private recorder?: Recorder
  private store?: InspectorStore
  private pruner?: ReturnType<typeof setInterval>

  register() {
    this.commands([InspectorClearCommand, InspectorPruneCommand])
  }

  boot() {
    if (!inspectorEnabled(this.app)) return
    const c = config(this.app)
    this.store = openStore(this.app)
    this.app.instance(InspectorStore, this.store)
    pruneStore(this.app, this.store)
    this.pruner = setInterval(() => this.store && pruneStore(this.app, this.store), HOUR)
    this.pruner.unref?.()
    const path = c.path ?? '/_inspector'
    this.recorder = new Recorder(this.app, this.store, {
      watch: c.watch,
      ignorePaths: [path, ...(c.ignore?.paths ?? [])],
      redact: c.redact,
      slowQueryMs: c.slowQueryMs,
      slowRequestMs: c.slowRequestMs,
    })
    this.recorder.start()
    if (this.app.has(Router)) inspectorRoutes(this.app.resolve(Router), () => this.store ?? openStore(this.app), path)
  }

  shutdown() {
    if (this.pruner) clearInterval(this.pruner)
    this.recorder?.stop()
    this.store?.close()
    this.recorder = undefined
    this.store = undefined
  }
}

const unavailable = (cmd: Command) => {
  cmd.error('The inspector runs only with APP_ENV=development (and inspector.enabled not false)')
  return 1
}

/** `cslug inspector:clear`: delete every entry. */
export class InspectorClearCommand extends Command {
  static signature = 'inspector:clear'
  static description = 'Delete every inspector entry (development only)'

  handle() {
    if (!inspectorEnabled(this.app)) return unavailable(this)
    const store = this.app.has(InspectorStore) ? this.app.resolve(InspectorStore) : openStore(this.app)
    this.success(`${store.clear()} entries deleted`)
    return 0
  }
}

/** `cslug inspector:prune`: delete entries past `inspector.keep` / `inspector.maxEntries`. */
export class InspectorPruneCommand extends Command {
  static signature = 'inspector:prune'
  static description = 'Delete old inspector entries (inspector.keep, inspector.maxEntries)'
  static args = { all: flag.boolean().describe('Delete every entry (same as inspector:clear)') }

  handle({ all }: Command.Args<typeof InspectorPruneCommand>) {
    if (!inspectorEnabled(this.app)) return unavailable(this)
    const store = this.app.has(InspectorStore) ? this.app.resolve(InspectorStore) : openStore(this.app)
    this.success(`${all ? store.clear() : pruneStore(this.app, store)} entries deleted`)
    return 0
  }
}
