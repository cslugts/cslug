# cslug guides

Developer-facing guides. They are written **before** the code, to decide whether the API feels right.
Every snippet is meant to compile against the final framework; if one can't, the API or the guide changes.

> New here? Read [00 — A tour](./00-tour.md) first: one feature through every layer.

| # | Guide | |
|---|---|---|
| 00 | [A tour: protected booking deposit](./00-tour.md) | End-to-end, every layer |
| 01 | [Getting started](./01-getting-started.md) | Create, run, first page |
| 02 | [Container & `@inject()`](./02-container-and-di.md) | `@inject(A, B)`, scopes, interfaces, tokens |
| 03 | [Service providers](./03-service-providers.md) | register → boot → shutdown |
| 04 | [Configuration & env](./04-configuration.md) | Typed config, validated env |
| 05 | [Routing & middleware](./05-routing-and-middleware.md) | Routes file, groups, names, middleware |
| 06 | [Controllers](./06-controllers.md) | Actions, context, responses |
| 07 | [Validation](./07-validation.md) | `v`, `Validator`, errors, forms |
| 08 | [Views: Vue on the server, islands, SCSS, Tailwind](./08-views-vue-scss.md) | Views, layouts, components, islands, forms, assets |
| 09 | [Database](./09-database.md) | Typed tables, query builder, `sql` tag, repositories, migrations |
| 10 | [Cache & locks](./10-cache.md) | Redis cache, `remember`, atomic locks, rate limits |
| 11 | [Queues & jobs](./11-queues-and-jobs.md) | Jobs, retries, after-commit, durable dispatch |
| 12 | [Scheduler](./12-scheduler.md) | `routes/schedule.ts`, once-per-tick |
| 13 | [Events](./13-events.md) | Typed events, queued listeners |
| 14 | [Mail & notifications](./14-mail-and-notifications.md) | Vue mail templates, channels, WhatsApp |
| 15 | [Auth & authorization](./15-auth-and-authorization.md) | Sessions, magic links, tokens, policies |
| 16 | [i18n](./16-i18n.md) | FR / EN / IT, money and dates |
| 17 | [Storage & webhooks](./17-storage-and-webhooks.md) | Uploads, signed URLs, verified idempotent webhooks |
| 18 | [AI](./18-ai.md) | Agents, tools, structured output, MCP |
| 19 | [Testing](./19-testing.md) | `testApp()`, fakes, DB isolation |
| 20 | [CLI & commands](./20-cli.md) | `cslug`, generators, custom commands |
| 21 | [Deployment](./21-deployment.md) | Processes, Docker, health checks |
| 22 | [Search](./22-search.md) | Full-text search over tables: languages, accents, ranking, highlights |
| 23 | [Observability](./23-observability.md) | Logs, traces and metrics: OpenTelemetry export, `/metrics` |
| 24 | [Security](./24-security.md) | CSP nonces, per-IP limit, IP filter, `security.txt`, lockout, breached passwords, audit log |
| 25 | [Workflows](./25-workflows.md) | Durable steps, sleeps, waits for events and signals, sagas |
| 26 | [Money, time and encryption](./26-money-time-and-encryption.md) | `Money`, `Clock`, `Encrypter` and key rotation, `afterCommit` |
| 27 | [Inspector](./27-inspector.md) | Development only: requests, queries, logs, jobs, mail, and what each request caused |
| 28 | [Social login](./28-social-login.md) | Sign in with GitHub, Google, Apple, Microsoft and more: OAuth 2 and OpenID Connect |
| 29 | [Billing](./29-billing.md) | Subscriptions and payments with Stripe or Omise: checkout, the customer portal, webhooks |
| 30 | [Realtime](./30-realtime.md) | Streamed chat replies, channels over server-sent events or WebSockets, pushes from jobs |
| 31 | [Feature flags](./31-feature-flags.md) | Gradual rollouts, A/B variants, per-user values, kill switches |
| 32 | [UI components](./32-ui-components.md) | Themed components, forms with live validation, layouts, data tables, charts (planned) |
| 33 | [Admin panels](./33-admin.md) | Resources, fields, filters, actions, dashboards over your repositories (planned) |
