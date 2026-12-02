# Packages

cslug is a set of small packages under the `@cslug` scope, developed in one monorepo and released together.
An app installs only what it uses: an API without HTML pages never installs Vue, and an app without AI never
installs `@cslug/ai`.

## Package list

| Package | Owns | Depends on | Built on |
|---|---|---|---|
| `@cslug/validation` | `v` (schemas, coercion, refinements, JSON Schema export, Standard Schema), `Validator`, `ValidationError` | — | — |
| `@cslug/core` | `Application`, container, `@inject`, `token`, `ServiceProvider`, config + env, events, logger, typed errors, ambient context, `Clock`, `Money`, **i18n** (`t()`, formatting), **contracts** (`Cache`, `Lock`, `RateLimiter`, `SessionStore`) with in-memory drivers, the MCP server protocol | validation | `AsyncLocalStorage`, `Intl` |
| `@cslug/http` | Router (incl. domain routing), middleware, `HttpContext`, request/response, cookies, sessions (via `SessionStore`), CSRF, CORS, `throttle()` (via `RateLimiter`), error rendering, static files, `/health/*` | core, validation | `Bun.serve` |
| `@cslug/vue` | `view()`, `renderStandalone()`, server `.vue` loader, `hydrate` → island transform, composables (`useT`, `useRequest`, `useForm`, `defineStore`), `route()`, formatters, `<Assets>`, `serialize()`, `Serialized<T>`, `mountIslands()`; build plugins at `@cslug/vue/build`; test preload `@cslug/vue/register` | http, validation (ICU messages in islands) · **peer: `vue`** · optional peers: `sass`, `tailwindcss`, `bun-plugin-tailwind` | `vue/server-renderer`, `vue/compiler-sfc`, `Bun.build` |
| `@cslug/database` | `Database`, column builders, `Row`/`NewRow`, query builder, `sql` tag, `Repository`, `preload`, transactions (+ `afterCommit` hooks in core context), locks, idempotency, migrations + differ, factories, seeders | core | `Bun.sql` |
| `@cslug/redis` | `Redis` connections, Lua helper; Redis drivers for core's `Cache`, `Lock`, `RateLimiter`, `SessionStore` | core | `Bun.redis` |
| `@cslug/queue` | `Job`, workers on Redis Streams, retries, delays, unique jobs, chains, batches, after-commit dispatch; **scheduler** (`defineSchedule`, cron, once-per-tick locks); durable outbox when `@cslug/database` is present | core, redis · optional: database | Redis Streams |
| `@cslug/auth` | Session and token guards, `Hash` (argon2id), magic links, TOTP, `Policy`, `gate`, `ability()` middleware | core, http, database | `Bun.password`, Web Crypto |
| `@cslug/mail` | `Mailer`, `Mailable`, CSS inlining + text part, transports: SMTP (own client), Resend/Postmark/Brevo (`fetch`), `log`, `array` | core · optional: vue (templates), queue (queued mail) | `Bun.connect`, `fetch` |
| `@cslug/notification` | `Notifier`, `Notification`, channels: mail, database, whatsapp, sms; delivery records | core · optional: mail, queue, database | — |
| `@cslug/storage` | `Storage` disks (local, s3, memory), signed URLs, direct uploads, upload type sniffing | core · optional: http (serves local signed URLs) | `Bun.file`, `Bun.s3` |
| `@cslug/webhook` | `verifySignature()`, `WebhookInbox` (exactly-once receipt), replay command | http, database | Web Crypto |
| `@cslug/ai` | `Agent`, `Tool`, structured output, streaming, MCP server/client, providers (Anthropic, OpenAI-compatible, fake); stored conversations and run records; embedding drivers for search (Voyage, OpenAI-compatible) | core, validation · optional: queue, http, database (conversations, runs), search (embeddings, `searchTool`, recall) | `fetch` |
| `@cslug/telemetry` | Records the spans and metrics packages report through core's `Tracer` / `Metrics`; OTLP/HTTP export of traces, metrics and logs, `/metrics` (Prometheus), sampling | core · optional: http | `fetch` |
| `@cslug/security` | CSP nonces (`ctx.nonce`, which `<Assets>` uses), per-IP limit, IP filter, `security.txt`, account lockout (on auth's events), breached-password check, audit log | core, http · optional: database (audit log), auth (lockout, auth events audited) | Web Crypto, `fetch` |
| `@cslug/workflow` | Durable execution (journaled steps, durable sleeps, waits for events and signals), workflows, sagas with compensations, `workflow:*` commands, `WorkflowFake` | core, database, queue · optional: security (audit) | PostgreSQL, Redis Streams |
| `@cslug/inspector` | Development-only dashboard: records requests, exceptions, queries, logs, events, jobs, schedules, mail, notifications, cache, outgoing HTTP, views and AI runs (from core's `Instrumentation`), redacted, in a SQLite file shared by `cslug dev`'s processes | core, http · optional: vue (views) | `bun:sqlite` |
| `@cslug/oauth` | Social login: `OAuth`, `oauth.driver(name).redirect(ctx)` / `.user(ctx)`, nine built-in providers (GitHub, Google, Apple, Microsoft, GitLab, Discord, Facebook, LinkedIn, X), `defineProvider()` for others, PKCE, OpenID Connect ID tokens verified, the `oauth` test fake; `SocialLogin` and `SocialAccounts` (linked accounts, login through auth) | core, http · optional: database, auth | `fetch`, Web Crypto |
| `@cslug/billing` | Billing through a driver (Stripe and Omise built in; `billing.unsupported` for what a driver lacks): `Billing` (`checkout()`, `portal()` on Stripe's hosted pages, `subscription()`, `subscribed()`, `invoices()`, `subscribe()`, `cancel()`, `sync()`), the provider's webhook route (signature, exactly once), subscription and payment events, `billing:sync`, the `subscribed()` middleware, the `billing` test fake | core, http, database, webhook · optional: auth | `fetch`, `node:crypto` |
| `@cslug/realtime` | Channels for browsers over server-sent events or WebSockets: `defineChannels()` (public, private with authorization), `Realtime.channel(name).send()` / `.stream()` from any process, history for resuming (`Last-Event-ID`), whispers, `/realtime/sse` and `/realtime/ws`, the `realtime` test fake; the browser client (`@cslug/realtime/client`) and Vue composables `useChat`, `useChannel` (`@cslug/realtime/vue`) | core, http · optional: redis, vue (external) | core's `PubSub`, Bun WebSockets |
| `@cslug/flags` | Feature flags: `defineFlag()` (typed handles, rich values, global switches), `Flags` per request (`active`, `value`, `for`, `load`, `activate`, `activateForEveryone`, `forget`, `purge`), sticky `percentage()` / `variant()`, stored in `cslug_flags`, the `flag()` middleware, the `flags` test fake; `useFlag`, `<Flag>` (`@cslug/flags/vue`) for the flags in `share` | core · optional: database, http, vue | `node:crypto` |
| `@cslug/search` | Full-text search over tables (`searchable()`: weighted, per-row language, accent-insensitive; `search()`: ranked, highlights, typos), `searchIndex()` for other documents, `search:reindex`, semantic and hybrid search (pgvector) through an `Embedder` contract | core, database · optional (planned): queue | PostgreSQL full text, `unaccent`, `pg_trgm`, `pgvector` (opt in) |
| `@cslug/vue-components` | Themed components (now: base components, themes, the component script, `ui:add`/`ui:diff`/`ui:theme`; overlays, forms with live validation, layouts with `AppShell`, `DataTable` with `tableQuery()`, SVG charts), CSS-variable themes, `variants()` | core, vue · optional: database (`tableQuery`) · **peer: `vue`** | Vue SFCs, `<dialog>`, `popover` |
| `@cslug/admin` | Admin panels (D21): `defineResource`, `field.*`, `admin(r, prefix, …)` (list, detail, forms with live validation, delete, policies), the panel's views, `make:admin-resource`; planned in M17: `filter.*`, `action()`, `metric.*`, `dashboard()`, `admin:publish` | core, validation, http, database, auth, vue, vue-components · **peer: `vue`** · planned optional: search, security, storage, queue | the packages it builds on |
| `@cslug/cli` | The `cslug` binary, `Command`, generators, `repl`, `describe`, `mcp:dev`, `dev`, `start` supervisor | core · optional: database (`mcp:dev` query) | `Bun.spawn` |
| `@cslug/testing` | `testApp()`, HTTP/HTML assertions, DB isolation, fakes, time travel | peers: every package it fakes | `bun test` |
| `create-cslug` | `bun create cslug` scaffolder: presets `--api`, `--web`, `--full`, `--auth`, `--tailwind` (literal template files) | — | — |

No package has a runtime dependency outside `@cslug/*`. The only third-party packages are `vue` (a peer of
`@cslug/vue`) and the optional asset compilers.

## Dependency graph

```
                         @cslug/validation
                                │
                           @cslug/core  ◄──────────── every package (peer dependency)
      ┌───────────┬────────────┼────────────┬───────────┬───────────┬──────────┐
  @cslug/http  @cslug/database  @cslug/redis  @cslug/storage  @cslug/ai   @cslug/cli
      │   │        │   │          │
      │   └─► @cslug/vue           └─► @cslug/queue ◄·· database (optional: outbox)
      │            │   │
      ├────────────┴───┴─► @cslug/auth (http + database)
      └──────────────────► @cslug/webhook (http + database)

  @cslug/mail ··► vue, queue (optional)        @cslug/notification ··► mail, queue, database (optional)
  @cslug/storage ··► http (optional)
  @cslug/search ─► database, ··► queue (planned)        @cslug/telemetry ··► http        @cslug/security ─► http ··► database, auth, oauth
  @cslug/workflow ─► database, queue ··► security        @cslug/ai ··► database, search (planned)
  @cslug/inspector ─► http ··► vue        @cslug/oauth ─► http ··► database, auth
  @cslug/billing ─► http, database, webhook ··► auth        @cslug/realtime ─► http ··► redis        @cslug/flags ··► database, http, vue
  @cslug/vue-components ─► vue ··► database        @cslug/admin ─► vue-components, database, auth
  ─► required     ··► optional peer
```

## Rules

1. **Contracts live in core, drivers in packages.** `Cache`, `Lock`, `RateLimiter` and `SessionStore`
   are abstract classes in `@cslug/core` with in-memory implementations. `@cslug/redis` binds Redis
   implementations when its provider is listed. `@cslug/http`'s `throttle()` and sessions therefore work without
   Redis in development and tests.
2. **Every package peer-depends on `@cslug/core`** (and on any `@cslug/*` package it builds on). An app always
   has exactly **one** copy of core, so one container, one ambient context and one `@inject` registry.
3. **Optional integrations are detected, not imported.** `@cslug/queue` holds jobs until commit through core's
   `afterCommit()` hook, which `@cslug/database` drives. It never imports `@cslug/database`. The durable outbox is
   enabled only if `Database` is bound.
4. **Each package has one provider** (`HttpProvider`, `DatabaseProvider`, …), listed in `bootstrap/providers.ts`.
   Core's own services (config, events, logger, i18n, in-memory drivers) need no provider.
5. **Packages contribute CLI commands through their provider** (`this.commands([MigrateCommand, …])`).
   `@cslug/cli` knows nothing about databases or queues. `cslug migrate` exists only if `@cslug/database` is
   installed.
6. **Public API = the package's `src/index.ts`.** No deep imports between packages (`@cslug/http/src/...` is a
   lint error). Subpath exports only where documented (`@cslug/http/middleware`, `@cslug/vue/build`, `@cslug/vue/register`,
   `@cslug/validation/form`).
7. **No cycles.** CI checks the graph above against the `package.json` files.

## Versioning and releases

- **Lockstep.** All packages share one version (`0.1.0`, `0.2.0`, …). An app pins one version for every
  `@cslug/*` dependency, and `cslug about` warns if they differ.
- One `CHANGELOG.md` at the repo root, with sections per package.
- `bun run release <version>` bumps every `package.json` (including peer ranges), runs typecheck and tests,
  and publishes in dependency order (validation → core → … → testing).
- Inside the monorepo, packages reference each other with `workspace:*`.

This is the part strav found painful with 27 packages. Here it is one script over 15 packages that share a
version, so nothing can drift.

## What an app installs

`bun create cslug` writes explicit dependencies for the chosen preset. There is no `cslug` meta-package.

| Preset | Packages |
|---|---|
| `--api` (JSON API) | validation, core, http, database, redis, cli · dev: testing |
| `--web` (default: pages + islands) | api + vue · peer: `vue` (`DatabaseProvider` and `RedisProvider` commented out) |
| `--web --auth` | web + auth |
| `--full` | web + auth, queue, mail, storage |
| add later | `cslug add queue`, `mail`, `storage`, `notification`, `webhook`, `search`, `telemetry`, `security`, `workflow`, `inspector`, `oauth`, `billing`, `realtime`, `flags`, `ai`, `tailwind` (several: `cslug add queue,mail`): installs the package, adds its provider and config |

The pilot app uses `--full` + notification + webhook. AI is added after the MVP.

## Size budget

Budgets count **lines of code**: no tests, comments or blank lines (`grep -cvE '^\s*(//|\*|/\*\*|\*/)|^\s*$'`).
Doc comments are encouraged, not penalised. They are **guides, not hard limits**: a package may go over when the
feature needs it. Report the size in the PR; a package far over its budget is a sign it should be simplified.

| Package | Lines of code |
|---|---|
| validation | 1,500 |
| core (incl. i18n, contracts) | 2,000 |
| http | 1,800 |
| vue | 1,500 |
| database | 2,500 |
| redis | 400 |
| queue (incl. scheduler) | 1,800 |
| auth | 1,000 |
| mail + notification | 1,200 |
| storage, webhook | 600 |
| ai | 1,500 |
| search | 1,000 |
| telemetry | 800 |
| security | 900 |
| workflow | 1,200 |
| cli + testing | 1,800 |
| vue-components (SFCs counted) | 3,500 |
| admin | 2,500 |
| create-cslug (templates not counted) | 200 |
| **Total** | **~22,000** |
