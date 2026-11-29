# Feature flags

Turn a feature on for some users before everyone, compare two versions of a page, give a plan a higher limit, keep
a kill switch. `@cslug/flags` decides once per user (or team, or guest) and stores the answer, so a user keeps
their variant from one request to the next, even after you change the rule.

## Setup

```bash
cslug add flags         # bun add @cslug/flags; FlagsProvider; config/flags.ts; app/flags.ts
cslug migrate           # cslug_flags: the value each scope got
```

## Defining flags

Flags are code, in `app/flags.ts`. The resolver decides for a scope (the signed-in user, `null` for a guest):

```ts
// app/flags.ts
import { defineFlag, percentage, variant } from '@cslug/flags'
import type { User } from '#app/tables/user-table'

/** The new checkout, for 10 % of users first. */
export const NewCheckout = defineFlag('new-checkout', (user) => percentage(user, 10))

/** An A/B test: half the users see the blue button. */
export const CheckoutColor = defineFlag('checkout-color', (user) => variant(user, { blue: 50, green: 50 }))

/** A rich value: the export limit. */
export const ExportLimit = defineFlag('export-limit', (user: User | null) =>
  user?.email.endsWith('@partner.example') ? 10_000 : 100,
)

/** One value for the whole app: a kill switch. */
export const Maintenance = defineFlag('maintenance', () => false, { scope: 'global' })
```

- **On or off**: return `true` or `false`.
- **A gradual rollout**: `percentage(user, 10)` is true for 10 % of users, always the same ones. Raise it to 25
  later: those already in stay in.
- **Variants**: `variant(user, { blue: 50, green: 50 })` picks one by weight, always the same for a user.
- **Rich values**: any JSON (a number, a string, an object). The handle is typed: `value(CheckoutColor)` is
  `'blue' | 'green'`, `value(ExportLimit)` a `number`.
- **Global**: `{ scope: 'global' }` has one value for everyone.

The resolver can be async and read the database (`user.betaTester`, the team's plan).

## Checking flags

```ts
// app/controllers/export-controller.ts
import { inject } from '@cslug/core'
import type { HttpContext } from '@cslug/http'
import { Flags } from '@cslug/flags'
import { ExportLimit, NewCheckout } from '#app/flags'

@inject()
export class ExportController {
  async index({ resolve }: HttpContext) {
    const flags = resolve(Flags)
    return { limit: await flags.value(ExportLimit), newCheckout: await flags.active(NewCheckout) }
  }
}
```

`resolve(Flags)` is the request's: without a scope it checks the signed-in user (else the guest), and it remembers
what it read, so checking a flag twice costs one query at most. Other scopes:

```ts
import { resolve } from '@cslug/core'
import { Flags } from '@cslug/flags'
import { NewCheckout } from '#app/flags'

const flags = resolve(Flags)
await flags.active(NewCheckout, otherUser)
await flags.for({ type: 'team', id: team.id }).active(NewCheckout)
await flags.load([NewCheckout], users) // a list page: every user's value in one query
```

### Routes

```ts
// routes/web.ts
import { defineRoutes } from '@cslug/http'
import { auth } from '@cslug/auth'
import { flag } from '@cslug/flags'
import { NewCheckout } from '#app/flags'
import { CheckoutController } from '#app/controllers/checkout-controller'

export default defineRoutes((r) => {
  r.group({ middleware: [auth()] }, (r) => {
    r.get('/checkout/new', [CheckoutController, 'create']).middleware(flag(NewCheckout))
  })
})
```

Without the flag the page does not exist (404). `flag(NewCheckout, { status: 403 })` answers 403,
`{ redirect: '/waitlist' }` redirects, and `flag(CheckoutColor, { value: 'green' })` requires a variant.

### Views and islands

List the flags pages may see in `config/flags.ts`; only those are resolved for the user and sent to the browser:

```ts
// config/flags.ts
import { defineConfig } from '@cslug/core'
import { CheckoutColor, NewCheckout } from '#app/flags'

export default defineConfig({
  store: 'database',
  share: [NewCheckout, CheckoutColor],
})
```

In an island, name the flag and import only its type, so no server code ends up in the browser bundle:

```vue
<!-- resources/components/checkout-banner.vue -->
<script setup lang="ts">
import { Flag, useFlag } from '@cslug/flags/vue'
import type { CheckoutColor } from '#app/flags'

const color = useFlag<typeof CheckoutColor>('checkout-color')
</script>

<template>
  <Flag flag="new-checkout">
    <p :class="color">Try the new checkout</p>
    <template #else><p>Checkout</p></template>
  </Flag>
</template>
```

`useFlag()` is the value (`undefined` for a flag not in `share`); `<Flag>` shows its default slot when the flag is
on, or equals `value`, and the `#else` slot otherwise. Server components can pass the handle itself:
`useFlag(NewCheckout)`, `<Flag :flag="NewCheckout">`.

## Changing flags

```ts
import { resolve } from '@cslug/core'
import { Flags } from '@cslug/flags'
import { ExportLimit, NewCheckout } from '#app/flags'

const flags = resolve(Flags)
await flags.activate(NewCheckout, user)       // this user is in
await flags.deactivate(NewCheckout, user)
await flags.set(ExportLimit, user, 500)
await flags.activateForEveryone(NewCheckout)  // every stored user, and those not seen yet
await flags.forget(NewCheckout, user)         // decide again for this user next time
await flags.purge(NewCheckout)                // decide again for everyone (after changing the resolver)
```

A support tool, a `cslug repl` session or a job can call these. They emit `FlagUpdated` / `FlagsPurged`.

## Scopes

| You pass | Stored as |
|---|---|
| nothing | the signed-in user, else `guest` |
| a user row (`{ id }`) | `user:<id>` |
| `{ type: 'team', id: team.id }` | `team:<id>` |
| a string (`'org:acme'`) | as it is |
| `null` | `guest` |
| a global flag | `global` |

All guests share one value: a guest rollout is all or nothing. Pass a scope of your own (a cookie id) for a sticky
per-visitor answer.

## How values are stored

The first check of a flag for a scope runs the resolver and stores its answer in `cslug_flags`; later checks read
it. That is why changing a resolver does not move users who already have a value: `purge()` the flag to re-roll.
`percentage()` and `variant()` hash the flag's name with the scope, so even before anything is stored, the same
user gets the same answer on every server.

Each check appears in `/_inspector` (kind `flag`) with where its value came from: the request, the table, or the
resolver.

## Testing

```ts
// tests/feature/flags.test.ts
import { test } from 'bun:test'
import { testApp } from '@cslug/testing'
import { ExportLimit, NewCheckout } from '#app/flags'
import { UserFactory } from '#database/factories/user-factory'

const t = testApp({ fakes: ['flags'] })

test('the export limit follows the flag', async () => {
  const user = await UserFactory.create()
  t.flags.set(ExportLimit, 500, user)
  await t.get('/exports').actingAs(user).assertOk().assertJson({ limit: 500 })
})

test('the new checkout is behind its flag', async () => {
  const user = await UserFactory.create()
  t.flags.set(NewCheckout, false)
  await t.get('/checkout/new').actingAs(user).assertNotFound()
  t.flags.set(NewCheckout, true)
  await t.get('/checkout/new').actingAs(user).assertOk()
})
```

With `fakes: ['flags']`, values live in memory: `set(flag, value)` for everyone, `set(flag, value, scope)` for one
scope; flags you do not set resolve with their resolvers.

## Reference

```ts
import { defineFlag, percentage, variant, Flags, FlagsProvider, flag, FlagsFake, FlagResolved, FlagUpdated,
  FlagsPurged, type FlagValue, type FlagScope, type FlagsConfig } from '@cslug/flags'
import { useFlag, useFlagActive, Flag } from '@cslug/flags/vue'
import { sharePageData, sharedData } from '@cslug/vue'
```

| | |
|---|---|
| `defineFlag(name, resolver, { scope? })` | A typed flag, in `app/flags.ts` |
| `percentage(scope, n)`, `variant(scope, weights)` | Sticky rollouts and A/B variants |
| `Flags` | `active`, `value`, `values`, `for`, `load`, `activate`, `deactivate`, `set`, `activateForEveryone`, `deactivateForEveryone`, `forget`, `purge` |
| `flag(flag, { value?, status?, redirect? })` | Route middleware |
| `FlagsConfig` | `store`, `share` |
| `useFlag(flag)`, `useFlagActive(flag)`, `<Flag :flag value>` | Views and islands, for the shared flags |
| `FlagsFake` | `fakes: ['flags']`: `set(flag, value, scope?)`, `reset()` |
| `sharePageData(key, (ctx) => value)`, `sharedData(key)` | Data for every page, from any package or app (`@cslug/vue`) |

Package docs: [packages/flags/docs](../packages/flags/docs/README.md). Decision: D17 in `docs/decisions.md`.
