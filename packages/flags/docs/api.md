# @cslug/flags: API

```ts
import { defineFlag, percentage, variant, scopeKey, flagOf, registry, Flags, FlagsProvider, flag, FlagStore,
  MemoryFlagStore, databaseFlagStore, FLAGS_MIGRATIONS, FlagResolved, FlagUpdated, FlagsPurged, FlagsFake,
  installFlagsFake, type Flag, type FlagRef, type FlagScope, type FlagValue, type FlagResolver, type ValueOf,
  type FlagsConfig } from '@cslug/flags'
```

| | |
|---|---|
| `defineFlag(name, resolver, { scope?: 'global' })` | A typed `Flag` handle, registered by name |
| `percentage(scope, n, salt?)`, `variant(scope, weights, salt?)` | Sticky, hashed |
| `Flags` | `active`, `inactive`, `value`, `values`, `for(scope)`, `load`, `set`, `activate`, `deactivate`, `activateForEveryone`, `deactivateForEveryone`, `forget`, `purge` |
| `FlagsProvider` | Binds `Flags` (scoped); the store; imports `app/flags.ts` |
| `FlagsConfig` | `{ store?: 'database' \| 'memory', share?: FlagRef[] }` |
| `flag(ref, { value?, status?, redirect? })` | Middleware |
| `FlagStore` | `get`, `add`, `set`, `setAll`, `forget`, `purge`; `MemoryFlagStore`, `databaseFlagStore(app)` |
| Events | `FlagResolved`, `FlagUpdated` `{ name, scope, value }`; `FlagsPurged` `{ name, count }` |
| `FlagsFake`, `installFlagsFake(app)` | `fakes: ['flags']`: `set(flag, value, scope?)`, `reset()`, `store` |

```ts
import { useFlag, useFlagActive, Flag } from '@cslug/flags/vue'
```

| | |
|---|---|
| `useFlag(flag \| name)` | The shared value for this page's user, or `undefined` |
| `useFlagActive(flag)` | Boolean |
| `<Flag :flag value?>` | Default slot when on (or equal), else `#else` |
