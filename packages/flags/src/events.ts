import { Event } from '@cslug/core'
import type { FlagValue } from './define'

/** A flag was resolved for a scope for the first time (the value is now stored). */
export class FlagResolved extends Event<{ name: string; scope: string; value: FlagValue }>('flags.resolved') {}

/** A flag was set by hand: for one scope, or for everyone (`scope: '*'`). */
export class FlagUpdated extends Event<{ name: string; scope: string; value: FlagValue }>('flags.updated') {}

/** Every stored value of a flag was deleted (it resolves again). */
export class FlagsPurged extends Event<{ name: string; count: number }>('flags.purged') {}
