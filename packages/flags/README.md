# @cslug/flags

Feature flags. Declare them in `app/flags.ts` with a resolver, check them with `await flags.active(NewCheckout)`:
the first answer for each user (or team, or guest) is stored, so they keep it. Gradual rollouts that stay sticky
(`percentage(user, 10)`), A/B variants (`variant(user, { blue: 50, green: 50 })`), rich values (a limit, a
configuration), global kill switches, and a `flag()` middleware for routes.

Part of [cslug](https://github.com/cslugts/cslug). Docs: [docs/README.md](docs/README.md), [docs/api.md](docs/api.md).
