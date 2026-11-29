/**
 * @cslug/flags: feature flags. `defineFlag()` in `app/flags.ts`; `await flags.active(NewCheckout)` resolves it for
 * the signed-in user once and stores the answer, so they keep it. Sticky `percentage()` rollouts, `variant()` A/B
 * tests, rich values, global switches; the `flag()` middleware.
 */

export {
  defineFlag,
  type Flag,
  type FlagRef,
  type FlagResolver,
  type FlagScope,
  type FlagValue,
  flagOf,
  percentage,
  registry,
  scopeKey,
  variant,
  type Widen,
} from './define'
export { FlagResolved, FlagsPurged, FlagUpdated } from './events'
export { FlagsFake, installFlagsFake } from './fake'
export { Flags, type ValueOf } from './flags'
export { flag } from './middleware'
export { type FlagsConfig, FlagsProvider } from './provider'
export { databaseFlagStore, FLAGS_MIGRATIONS, FlagStore, MemoryFlagStore } from './store'
