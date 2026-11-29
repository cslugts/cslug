import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { CslugError, Instrumentation, ServiceProvider } from '@cslug/core'
import { Flags } from './flags'
import { databaseFlagStore, type FlagStore, MemoryFlagStore } from './store'

/** `config/flags.ts`. */
export type FlagsConfig = {
  /** `database` (default when @cslug/database is installed) or `memory` (one process, lost on restart). */
  store?: 'database' | 'memory'
}

/**
 * Feature flags: binds `Flags` (one per request or job, remembering what it resolved) on the `cslug_flags` table
 * (with @cslug/database) or memory, and loads `app/flags.ts`, where `defineFlag()` declares them.
 */
export class FlagsProvider extends ServiceProvider {
  private store?: FlagStore

  register() {
    this.app.scoped(
      Flags,
      (c) =>
        new Flags(
          () => this.currentStore(),
          () => c.resolve(Instrumentation),
        ),
    )
  }

  private currentStore(): FlagStore {
    if (!this.store) this.store = new MemoryFlagStore()
    return this.store
  }

  async boot() {
    const config = this.app.config<FlagsConfig | undefined>('flags') ?? {}
    if (config.store !== 'memory') this.store = await databaseFlagStore(this.app)
    this.store ??= new MemoryFlagStore()
    for (const file of ['app/flags.ts', 'app/flags/index.ts']) {
      const path = join(this.app.rootDir, file)
      if (!existsSync(path)) continue
      try {
        await import(path)
      } catch (error) {
        throw new CslugError('flags.load_failed', `${file} could not be loaded`, { cause: error })
      }
      break
    }
  }
}
