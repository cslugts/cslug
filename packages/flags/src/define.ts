import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash } from 'node:crypto'
import { CslugError } from '@cslug/core'

/** Who a flag is resolved for: a user (anything with an `id`), `{ type: 'team', id }`, a key string, or a guest. */
export type FlagScope = { id: unknown; type?: string } | string | null

/** A JSON value a flag resolves to: `true` / `false`, a variant name, a number, an object. */
export type FlagValue = boolean | string | number | null | FlagValue[] | { [key: string]: FlagValue }

export type FlagResolver<T extends FlagValue, S = never> = (scope: S | null) => T | Promise<T>

/** A defined flag: its name, how it resolves, and whether it is per scope or one value for the whole app. */
export type Flag<T extends FlagValue = FlagValue, S = never> = {
  readonly name: string
  readonly resolve: FlagResolver<T, S>
  readonly global: boolean
}

/** A flag, by its handle or its name. */
// a resolver's scope parameter is contravariant: Flag<T, User> is a Flag<T, never>
export type FlagRef<T extends FlagValue = FlagValue> = Flag<T, never> | string

/** A flag's value type as code uses it: numbers and booleans widened (a limit can be set to any number), string
 * unions kept (variants). */
export type Widen<T> = T extends number ? number : T extends boolean ? boolean : T

/** Every flag `defineFlag()` created in this process, by name. */
export const registry = new Map<string, Flag<FlagValue, never>>()

/**
 * A flag: `export const NewCheckout = defineFlag('new-checkout', (user) => percentage(user, 10))`. The resolver gets
 * the scope (the signed-in user by default, `null` for a guest) and its answer is stored, so the scope keeps it.
 * `{ scope: 'global' }`: one value for everyone (a kill switch).
 */
// biome-ignore lint/suspicious/noExplicitAny: a resolver types its own scope (`(user: User | null) => …`)
export function defineFlag<T extends FlagValue, S = any>(
  name: string,
  resolve: FlagResolver<T, S>,
  options: { scope?: 'global' } = {},
): Flag<Widen<T>, S> {
  if (!/^[A-Za-z0-9][\w.:-]{0,99}$/.test(name))
    throw new CslugError('flags.invalid_name', `"${name}" is not a flag name (letters, digits, _ . : -)`)
  const flag = { name, resolve, global: options.scope === 'global' } as unknown as Flag<Widen<T>, S>
  registry.set(name, flag as unknown as Flag<FlagValue, never>)
  return flag
}

/** The flag for a handle or a name; `flags.unknown` when no `defineFlag()` made it. */
export function flagOf(ref: FlagRef): Flag<FlagValue, never> {
  const name = typeof ref === 'string' ? ref : ref.name
  const flag = registry.get(name)
  if (!flag)
    throw new CslugError('flags.unknown', `No flag named "${name}" (define it with defineFlag() in app/flags.ts)`)
  return flag
}

/** How a scope is stored: `user:42`, `team:7`, a string as it is, `guest`, or `global`. */
export function scopeKey(scope: FlagScope): string {
  if (scope === null || scope === undefined) return 'guest'
  if (typeof scope === 'string') return scope
  return `${scope.type ?? 'user'}:${String(scope.id)}`
}

/** A number in [0, 100) from a flag name and a scope: the same pair always lands at the same place. */
function bucket(salt: string, scope: FlagScope): number {
  const digest = createHash('sha256')
    .update(`${salt}\u0000${scopeKey(scope)}`)
    .digest()
  return (digest.readUInt32BE(0) / 0x1_0000_0000) * 100
}

/**
 * True for `percent` % of scopes, always the same ones: `percentage(user, 10)`. Raising the percentage keeps those
 * already in. `salt` (default: the flag being resolved) separates rollouts that would otherwise pick the same users.
 */
export function percentage(scope: FlagScope, percent: number, salt?: string): boolean {
  return bucket(salt ?? resolving.getStore() ?? '', scope) < percent
}

/** One of the variants, by weight, always the same for a scope: `variant(user, { blue: 50, green: 50 })`. */
export function variant<V extends string>(scope: FlagScope, weights: Record<V, number>, salt?: string): V {
  const entries = Object.entries(weights) as [V, number][]
  const total = entries.reduce((sum, [, w]) => sum + w, 0)
  if (!entries.length || total <= 0) throw new CslugError('flags.no_variants', 'variant() needs positive weights')
  let point = (bucket(salt ?? resolving.getStore() ?? '', scope) / 100) * total
  for (const [name, weight] of entries) {
    if (point < weight) return name
    point -= weight
  }
  return (entries[entries.length - 1] as [V, number])[0]
}

/** @internal The flag whose resolver is running (the default salt of `percentage()` and `variant()`), per async flow. */
const resolving = new AsyncLocalStorage<string>()

/** @internal Run a resolver with its flag's name as the default salt. */
export function withFlag<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
  return resolving.run(name, async () => fn())
}
