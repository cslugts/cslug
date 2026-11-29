# @cslug/flags

## Defining flags

`app/flags.ts` (or `app/flags/index.ts`) is imported by `FlagsProvider` at boot:

```ts
import { defineFlag, percentage, variant } from '@cslug/flags'

export const NewCheckout = defineFlag('new-checkout', (user) => percentage(user, 10))
export const CheckoutColor = defineFlag('checkout-color', (user) => variant(user, { blue: 50, green: 50 }))
export const ExportLimit = defineFlag('export-limit', (user: User | null) => (user?.plan === 'pro' ? 10_000 : 100))
export const Maintenance = defineFlag('maintenance', () => false, { scope: 'global' })
```

A name is letters, digits and `_ . : -` (100 at most). The resolver gets the scope (`null` for a guest), may be
async, and returns a JSON value. The handle carries the value's type.

`percentage(scope, n, salt?)` is true for `n` % of scopes and `variant(scope, weights, salt?)` picks a weighted
variant: both hash the salt (by default the flag being resolved) and the scope key with SHA-256, so the same scope
always gets the same answer, raising a percentage keeps those already in, and two flags pick independently.

## Scopes

| Scope | Key |
|---|---|
| (default) | the signed-in user of the current request (`ctx.auth`, @cslug/auth), else the guest |
| `null` | `guest` |
| `'org:1'` (a string) | as it is |
| `{ id: 42 }` | `user:42` |
| `{ type: 'team', id: 7 }` | `team:7` |
| a global flag | `global`, whatever the scope |

## Resolution

`Flags` is scoped (one per request, job or command): `value(flag, scope)` looks in its memo, then the stored row of
`(flag, scope)`, then the flag's `'*'` row (set by `activateForEveryone`), then runs the resolver and stores the
answer with `insert … on conflict do nothing` before reading it back (two first checks at once keep one value).
`FlagResolved` is emitted for a first resolution. Each check is reported to `Instrumentation` as `flag` with its
`source`: `memo`, `store` or `resolver`.

`load(flags, scopes)` reads the stored values of several flags for many scopes in one query (a list page).

| | |
|---|---|
| `set(flag, scope, value)`, `activate(flag, scope?, value = true)`, `deactivate(flag, scope?)` | One scope; `FlagUpdated` |
| `activateForEveryone(flag, value = true)`, `deactivateForEveryone(flag)` | Every stored row of the flag, and `'*'` for scopes not stored yet; `FlagUpdated` with `scope: '*'` |
| `forget(flag, scope?)` | Drop one stored value: it resolves again |
| `purge(flag)` | Drop every stored value (and `'*'`); `FlagsPurged` |

## Storage

`cslug_flags` (`name`, `scope`, `value jsonb`, primary key `(name, scope)`), migrated with `cslug migrate` when
`@cslug/database` is installed. `flags.store: 'memory'` (or no database) keeps values in the process.

## Middleware

`flag(NewCheckout, { value?, status?, redirect? })` (from `@cslug/flags`): the route answers when the flag is on
for the signed-in user (or equals `value`); otherwise a 404, a 403 with `status: 403`, or a redirect to `redirect`
(not for JSON requests).

## Testing

`fakes: ['flags']` → `FlagsFake`: values in memory (nothing written to the database). `set(flag, value)` for
everyone, `set(flag, value, scope)` for one scope; `reset()`. Other flags resolve with their resolvers.

## Views and islands

`share` in `config/flags.ts` lists the flags resolved for the signed-in user on every page (through
`sharePageData('flags', …)` of `@cslug/vue`, registered at boot, removed at shutdown). Only those reach views and
the browser. `@cslug/flags/vue` (no server code: islands can import it):
- `useFlag(flag | name)` → the value, or `undefined` when not shared; in an island, `useFlag<typeof Flag>('name')`
  with `import type`, so the flag definitions (and `node:crypto`) stay on the server;
- `useFlagActive(flag)` → boolean;
- `<Flag :flag value?>` → the default slot when on (or equal to `value`), else `#else`.
