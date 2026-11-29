import { currentContext, type Instrumentation } from '@cslug/core'
import { type Flag, type FlagRef, type FlagScope, type FlagValue, flagOf, scopeKey, withFlag } from './define'
import { FlagResolved, FlagsPurged, FlagUpdated } from './events'
import { type FlagStore, storeKey } from './store'

/** The value type of a flag handle (`boolean`, `'blue' | 'green'`…); `FlagValue` for a name. */
export type ValueOf<R> = R extends Flag<infer T, never> ? T : FlagValue

/** The signed-in user of the current request (@cslug/auth's `ctx.auth`, read without depending on it). */
function currentUser(): FlagScope {
  const http = currentContext()?.http as { auth?: { userOrNull(): { id: unknown } | null } } | undefined
  return http?.auth?.userOrNull() ?? null
}

/**
 * Feature flags for this request (or job): `await flags.active(NewCheckout)` for the signed-in user,
 * `await flags.value(CheckoutColor, team)` for another scope. A value is resolved once per scope and stored, then
 * read back; within a request it is remembered.
 */
export class Flags {
  private readonly memo = new Map<string, FlagValue>()

  constructor(
    private readonly store: () => FlagStore,
    private readonly instrumentation: () => Instrumentation,
  ) {}

  /** The flags for another scope: `flags.for({ type: 'team', id: team.id }).active(NewCheckout)`. */
  for(scope: FlagScope) {
    return {
      active: (flag: FlagRef) => this.active(flag, scope),
      value: <R extends FlagRef>(flag: R) => this.value(flag, scope),
      values: (list: FlagRef[]) => this.values(list, scope),
    }
  }

  private keyOf(flag: Flag<FlagValue, never>, scope: FlagScope | undefined): { key: string; scope: FlagScope } {
    if (flag.global) return { key: 'global', scope: null }
    const s = scope === undefined ? currentUser() : scope
    return { key: scopeKey(s), scope: s }
  }

  /** The flag's value is truthy (on, a variant, a positive limit). */
  async active(flag: FlagRef, scope?: FlagScope): Promise<boolean> {
    return Boolean(await this.value(flag, scope))
  }

  async inactive(flag: FlagRef, scope?: FlagScope): Promise<boolean> {
    return !(await this.active(flag, scope))
  }

  /** The flag's value for the scope (default: the signed-in user, else the guest scope). */
  async value<R extends FlagRef>(ref: R, scope?: FlagScope): Promise<ValueOf<R>> {
    const flag = flagOf(ref)
    const { key, scope: resolvedScope } = this.keyOf(flag, scope)
    const mk = storeKey(flag.name, key)
    if (this.memo.has(mk)) {
      this.report(flag.name, key, this.memo.get(mk) as FlagValue, 'memo')
      return this.memo.get(mk) as ValueOf<R>
    }
    await this.load([flag.name], [key])
    if (this.memo.has(mk)) {
      this.report(flag.name, key, this.memo.get(mk) as FlagValue, 'store')
      return this.memo.get(mk) as ValueOf<R>
    }
    const resolved = await withFlag(flag.name, () => flag.resolve(resolvedScope as never))
    const value = await this.store().add(flag.name, key, resolved ?? null)
    this.memo.set(mk, value)
    this.report(flag.name, key, value, 'resolver')
    await FlagResolved.emit({ name: flag.name, scope: key, value })
    return value as ValueOf<R>
  }

  /** Several flags for one scope: `{ 'new-checkout': true, 'checkout-color': 'blue' }`. */
  async values(list: FlagRef[], scope?: FlagScope): Promise<Record<string, FlagValue>> {
    const flags = list.map(flagOf)
    await this.load(
      flags.map((f) => f.name),
      flags.map((f) => this.keyOf(f, scope).key),
    )
    const out: Record<string, FlagValue> = {}
    for (const f of flags) out[f.name] = await this.value(f.name, scope)
    return out
  }

  /**
   * Read the stored values of these flags for many scopes in one query (a list page checking a flag per row):
   * `await flags.load([NewCheckout], users)`. Values that are missing still resolve when asked for.
   */
  async load(list: (FlagRef | string)[], scopes: (FlagScope | string)[]): Promise<void> {
    const names = list.map((f) => flagOf(f).name)
    const keys = [...new Set(scopes.map((s) => (typeof s === 'string' ? s : scopeKey(s))))]
    const missing = keys.filter((k) => names.some((n) => !this.memo.has(storeKey(n, k))))
    if (!missing.length) return
    const stored = await this.store().get(names, [...missing, '*'])
    for (const n of names)
      for (const k of missing) {
        const own = stored.get(storeKey(n, k))
        const everyone = stored.get(storeKey(n, '*'))
        if (own !== undefined) this.memo.set(storeKey(n, k), own)
        else if (everyone !== undefined) this.memo.set(storeKey(n, k), everyone)
      }
  }

  /** Set the value for one scope (default: the signed-in user). */
  async set<R extends FlagRef>(ref: R, scope: FlagScope | undefined, value: ValueOf<R>): Promise<void> {
    const flag = flagOf(ref)
    const { key } = this.keyOf(flag, scope)
    await this.store().set(flag.name, key, value)
    this.memo.set(storeKey(flag.name, key), value)
    await FlagUpdated.emit({ name: flag.name, scope: key, value })
  }

  activate(flag: FlagRef, scope?: FlagScope, value: FlagValue = true): Promise<void> {
    return this.set(flag as string, scope, value)
  }

  deactivate(flag: FlagRef, scope?: FlagScope): Promise<void> {
    return this.set(flag as string, scope, false)
  }

  /** Everyone: every stored scope gets the value, and so does every scope resolved later (until `purge`). */
  async activateForEveryone(ref: FlagRef, value: FlagValue = true): Promise<void> {
    const flag = flagOf(ref)
    await this.store().setAll(flag.name, value)
    for (const k of [...this.memo.keys()]) if (k.startsWith(`${flag.name}\u0000`)) this.memo.set(k, value)
    await FlagUpdated.emit({ name: flag.name, scope: '*', value })
  }

  deactivateForEveryone(flag: FlagRef): Promise<void> {
    return this.activateForEveryone(flag, false)
  }

  /** Drop the stored value for one scope: it resolves again next time. */
  async forget(ref: FlagRef, scope?: FlagScope): Promise<void> {
    const flag = flagOf(ref)
    const { key } = this.keyOf(flag, scope)
    await this.store().forget(flag.name, key)
    this.memo.delete(storeKey(flag.name, key))
  }

  /** Drop every stored value of a flag (after changing its resolver): everyone resolves again. */
  async purge(ref: FlagRef | string): Promise<number> {
    const name = typeof ref === 'string' ? ref : ref.name
    const count = await this.store().purge(name)
    for (const k of [...this.memo.keys()]) if (k.startsWith(`${name}\u0000`)) this.memo.delete(k)
    await FlagsPurged.emit({ name, count })
    return count
  }

  private report(name: string, scope: string, value: FlagValue, source: 'memo' | 'store' | 'resolver') {
    this.instrumentation().report('flag', () => ({ name, scope, value, source }))
  }
}
