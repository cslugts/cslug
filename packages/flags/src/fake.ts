import type { Application } from '@cslug/core'
import { Instrumentation } from '@cslug/core'
import { type FlagRef, type FlagScope, type FlagValue, flagOf, scopeKey } from './define'
import { Flags } from './flags'
import { MemoryFlagStore } from './store'

/**
 * `fakes: ['flags']`: values live in memory (nothing is written to the database), and a test sets what it needs:
 * `t.flags.set(NewCheckout, true)` for everyone, `t.flags.set(CheckoutColor, 'green', user)` for one scope. Other
 * flags resolve with their resolver, in memory.
 */
export class FlagsFake {
  readonly store = new MemoryFlagStore()

  constructor(private readonly app: Application) {}

  /** A value for everyone (no scope), or for one scope. */
  set(ref: FlagRef, value: FlagValue, scope?: FlagScope): this {
    const flag = flagOf(ref)
    const key = scope === undefined ? '*' : flag.global ? 'global' : scopeKey(scope)
    void this.store.set(flag.name, key, value)
    return this
  }

  /** Forget every value set or resolved so far. */
  reset(): this {
    this.store.values.clear()
    return this
  }

  /** @internal A `Flags` on the fake's memory store. */
  flags(): Flags {
    return new Flags(
      () => this.store,
      () => this.app.resolve(Instrumentation),
    )
  }
}

/** `fakes: ['flags']`. */
export function installFlagsFake(app: Application): FlagsFake {
  const fake = new FlagsFake(app)
  // each request scope gets its own Flags (its memo) on the fake's memory store
  app.scoped(Flags, () => fake.flags())
  return fake
}
