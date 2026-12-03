# Changelog

All `@cslug/*` packages share one version (lockstep). Entries are grouped by package.

## 0.27.0 (2026-12-03)

The HTTP kernel does about 60% less work per request; `HttpKernel.handle()` accepts `ip` as a function.

### Performance
- **http:** a request costs about 60% less CPU inside the kernel (`scripts/bench-http.ts`: 22.5 → 8.9 µs for a JSON
  route, 29 → 13 µs for a controller route with a parameter, on one core). Responses are no longer copied:
  `ctx.response`'s headers, cookies and status are merged into the handler's `Response`, and a new one is built only
  for HEAD, a changed status or immutable headers. `json()` skips its bigint replacer unless the data has a bigint.
  Static routes are found with a lookup instead of the route regexes. The URL is parsed once; the client IP (and
  `X-Forwarded-For`) is looked up only when `ctx.request.ip()` is read: `HttpKernel.handle()` accepts `ip` as a
  function. The kernel reads its config once and skips the request span when tracing is off. `isClass()` (class
  middleware and controllers) is remembered per function. `bodyLimit()` parses its size once and
  `securityHeaders()` reads `app.env` once. Behaviour is unchanged.
- **core:** `Logger.child()` reuses its parent's targets and redaction list instead of working them out again.

## 0.26.0 (2026-12-02)

A new app no longer needs PostgreSQL or Redis: `bun create cslug` makes pages only, and auth is `--auth`.

### Breaking changes
- **create-cslug:** `--web` (the default) no longer includes auth. Its `bootstrap/providers.ts` has
  `DatabaseProvider` and `RedisProvider` commented out (cache, locks, rate limits and sessions in memory), and the
  next steps skip `docker compose up` and `cslug migrate`. Use `--web --auth` for what `--web` used to give: users,
  register / log in / two-factor, the dashboard and their tests. `--full` includes auth. Existing apps are unaffected.

### Features
- **create-cslug:** `--auth` (with `--web`): the new `auth` template layer. `layers(preset, { auth, tailwind })` is
  exported; `packageJson(name, layers, version)` takes the layers instead of a preset and a Tailwind flag.

## 0.25.0 (2026-11-30)

New package `@cslug/admin`: an admin panel for your repositories, with filters, actions, relations and dashboards.

### Features
- **admin:** dashboards and metrics: `dashboard(title, [...])` (in the sidebar, the first at the panel's root),
  `metric.value` (count, sum, avg; a period compared with the one before), `metric.trend` (line or bar per day, week
  or month), `metric.partition` (donut), `metric.table`, `metric.custom`; a resource's `metrics` above its list.
  `cslug admin:publish` copies the pages to `resources/views/admin/`, which the panel then uses.
  `cslug make:crud <Name> --admin` also writes an admin resource.
- **admin:** the list's slot rows are typed (an app's `vue-tsc` checked them as `unknown`).
- **admin:** new package `@cslug/admin` (D21, guide 33), first part. `defineResource(Repository, { fields, policy,
  title, search, … })` with `field.*` (id, text, textarea, email, url, number, money, boolean, select, date,
  datetime, json, computed; labels, places, rules, `nullable`, `default`, `unique`, `readonly`, `format`), and
  `admin(r, '/admin', { resources, brand, middleware })`: a sidebar of resources, a list (search, sort, pages,
  per-row actions), a detail page, create and edit forms (an island that validates live through the store and
  update request handlers; plain posts work before it hydrates), deletion, all authorized by the resource's policy.
  `cslug add admin`, `cslug make:admin-resource <Name>` (a field per column of the table).
- **admin:** filters (`filter.select`, `boolean`, `dateRange`, `custom`) in the list's GET form, saved views (tabs),
  actions (`action(…).handle()` or `.queue(Job)`, with confirm fields; on the checked rows or one record; allowed
  per record by the policy's method of the action's name; audited with `@cslug/security`), and a global search in the
  top bar.
- **admin:** relations: `field.belongsTo(col, Resource)` (the related title, linked; a combobox searching the related
  resource in the forms; the value must exist) and `field.hasMany(Resource, { foreignKey })` (the first related
  records on the record page, the total, "All n"); `filter.belongsTo(col)`; `GET /<slug>/options?q=`.
  `make:admin-resource` suggests `belongsTo` for `…Id` columns.
- **vue-components:** `Combobox` (type to choose from `options` or a `search` URL; keyboard, clearable);
  `DescriptionList` items take an `href`.
- **vue-components:** `DataTable` takes a `#filters` slot (controls in its toolbar form) and `filterKeys` (cleared by
  "Reset"); its bulk form is empty and joined with `form="…"`, so a bulk action can open a dialog.

### Fixes
- **vue:** dev builds (`cslug dev`, `cslug build --dev`) version their asset URLs with a content hash
  (`/build/resources/client.css?v=1k2j3h4g`), so a browser or CDN no longer serves a stale copy. Production builds
  already hash their file names.

## 0.24.2 (2026-11-29)

Fix: under `cslug dev`, pages no longer hang after a few navigations.

### Fixes
- **vue:** under `cslug dev`, going back and forth between pages (login ↔ register) stalled after about six pages and
  then hung. Each page's live-reload stream (`/__cslug/live`) stayed open while Chrome kept the old page in its
  back/forward cache, and over HTTP/1.1 a browser allows six connections per host. The dev client now closes the
  stream on `pagehide` (and reloads a page restored from that cache). The inspector was not involved.
- **realtime:** the browser client drops its SSE stream or WebSocket while the page is in the back/forward cache
  (`pagehide`) and reconnects when it is shown again, resuming from the last message id; `suspend()`, `resume()`.
  An app with channels open could otherwise run out of connections the same way. `close()` removes its page
  listeners.

## 0.24.1 (2026-11-29)

Fix: components copied with `cslug ui:add` no longer break the app.

### Fixes
- **vue-components:** components copied with `cslug ui:add` (`button`, `field`, `form`, `radio-group`) imported
  `FORM`, `FIELD` and `provideForm`, which the package did not export, so a copied button broke the app. They are
  exported now (with `getPath`, `setPath`, `serverInput`), and a test checks every copy's imports against the
  package's exports.

## 0.24.0 (2026-11-29)

UI components: the new `@cslug/vue-components` (D21, guide 32) — themes, base components, overlays, forms with live
validation, layouts with `AppShell`, data tables and SVG charts, server first, and copies with `cslug ui:add`. The
starter kit is built with them. Islands now render on the server as their own app.

### Features
- **vue:** components from packages (D21, the first step of M16). `.vue` files of installed packages compile on the
  server and in the browser build like the app's, with island ids `pkg:<package>/<path>`. A package declares, in
  its package.json's `cslug` field, the components it exports by name (so `<LineChart hydrate>` imported by name
  becomes an island), a browser `runtime` script, and `views` searched for islands. `useRuntime('<package>')` in a
  component makes `<Assets>` add that script to the page, once and only there. The manifest gains `runtimes`.
  Linked workspace packages outside the app folder build too. `vuePackages()`, `packageOf()`.
- **vue-components:** new package `@cslug/vue-components` (D21, guide 32), first part. Theme tokens (`--cs-*`,
  light and dark, `@layer cslug.tokens, cslug.components`), presets and the optional Tailwind preset; base
  components `Button`, `Badge`, `Card`, `Alert` (dismissible), `Avatar`, `Icon` (69 Lucide icons), `Spinner`,
  `Separator`, `Skeleton`, `Kbd`, `VisuallyHidden`, `ThemeToggle`, `ThemeScript`; `variants()`; the component
  script (added only to pages that need it). `cslug add vue-components`; `cslug ui:add` copies components into
  `resources/components/ui/`, `ui:diff` compares a copy with the package, `ui:theme` applies a preset.
- **vue-components:** overlays and navigation: `Dialog`, `Drawer`, `ConfirmDialog` (posts a form with the CSRF token
  and `_method`), `Popover`, `Tooltip` (CSS only), `DropdownMenu` with `MenuItem` (link, form post or button) and
  `MenuSeparator`, `Tabs`/`Tab` (`remember` in the hash), `Accordion`/`AccordionItem` (native `<details name>`),
  `Toaster` (flash messages, no script) and `toast()`, `Breadcrumbs`, `Pagination`. In server views they work
  through the component script (native `<dialog>` and `popover`, keyboard navigation); in islands with
  `v-model:open` / `v-model`. Checked in headless Chrome.
- **vue-components:** forms: `Form`, `Field`, `FieldGroup`, `Input`, `Textarea`, `Select`, `Checkbox`, `Switch`,
  `RadioGroup`, `MoneyInput` (minor units). With a `useForm()` form (an island) fields bind to it, show its errors
  and validate live on blur; without, a plain form (CSRF, `_method`) shows the old input and errors after a failed
  post. A submit button is busy while its form submits. `useControl()` for controls of your own.
- **vue-components:** layouts: `AppShell` (a sidebar that collapses, remembered and restored before paint, and is a
  drawer on small screens; a top bar; an optional right panel), `NavItem` (current from the request URL) and
  `NavGroup`, `PageHeader`, `Section`, `EmptyState`, `AuthLayout`, and the primitives `Grid` (columns per breakpoint),
  `Stack`, `Cluster`, `Split`, `Container`. A `Form` with a `useForm()` form carries the CSRF token too, so an
  island's form posts like a plain one before it hydrates.
- **vue-components:** `DataTable` and `tableQuery()` (`@cslug/vue-components/server`, with `@cslug/database`): a list
  driven by the URL (search, filters, sorting, pages; no JavaScript needed), formatted cells, cell and row-action
  slots, selectable rows with a select-all and a bulk-action form; `DescriptionList`.
- **vue-components:** charts, as SVG drawn on the server: `LineChart`, `AreaChart`, `BarChart` (grouped, stacked,
  horizontal), `PieChart`, `DonutChart`, `Sparkline`, `StatCard` (value, trend, sparkline), `ProgressRing`. Native
  hover titles and a data table without script; hydrated, a tooltip and a crosshair. The engine (`niceTicks`,
  scales, `monotonePath`, `arcPath`, `stack`…) is exported. `DataTable` formats `Money` cells.
- **starter-kit:** built with the components: the app shell for signed-in users, `AuthLayout` and `Form`/`Field` for
  the auth pages, `PageHeader`, `EmptyState` and a `Form` island for the todos.

### Fixes
- **vue:** an island renders on the server as its own app (sharing the page's render state), as it is mounted in
  the browser: `useId()` and `inject()` match and the island hydrates without mismatches (before, ids from
  `useId()` differed and Vue skipped event listeners on mismatched elements). The page's `provide()` no longer
  reaches an island's server render, matching the browser.

## 0.23.0 (2026-11-29)

Billing drivers: Stripe and now Omise (Southeast Asia, Japan), behind one `BillingDriver` interface. The README now
warns against production use before 1.0.

### Features
- **billing:** payment-provider drivers. `Billing` talks to the provider through a `BillingDriver` (`driver` in
  `config/billing.ts`, default `'stripe'`, or a driver of your own); `StripeDriver` is built in. A driver may lack
  hosted checkout, the portal or invoices: calling one throws `BillingUnsupportedError` (`billing.unsupported`,
  501); `billing.supports(feature)` asks first. Each customer row records its `provider` (new migration). D15
  amended.
- **billing:** the Omise driver (`driver: 'omise'`, Southeast Asia and Japan). Omise has no hosted pages:
  `billing.subscribe(user, { token, plan, subscription?, trialDays? })` saves an Omise.js card token, charges the
  first period (a declined card throws and nothing is scheduled) and creates a charge schedule; plans are in
  `omise.plans` (Omise has no prices). `billing.cancel(user, name?)` deletes the schedule. Webhooks are checked
  with `Omise-Signature` and each event is read from Omise again. `billing.omise` is the client;
  `omiseHeaders(event)` signs a test event. Portal, hosted checkout and invoices throw `billing.unsupported`.

### Breaking changes
- **billing:** `StripeWebhooks` is now `BillingWebhooks` (`process(payload)`). `BillingError.stripe` is now
  `BillingError.provider`, and `billing.stripe_error` is now `billing.provider_error`. `billing.stripe` throws
  `billing.unsupported` under another driver.

## 0.22.0 (2026-11-29)

Request handlers: one class per request (`authorize`, `validate`, `handle`), with live validation built in.

### Features
- **http:** request handlers (decision D20). `r.post('/login', LoginHandler)` with `class LoginHandler extends
  RequestHandler<Input>`: the kernel runs `authorize(ctx)` (throw 401/403/419, or return `false` for a 403), then
  `validate(ctx)` (returns the input; 422), then `handle(ctx, input)`. Live validation works on handler routes
  without `.validates()` (authorize and validate for the asked fields, never handle); `request.validate()` checks
  only the asked fields during live validation. `cslug make:handler`.

## 0.21.0 (2026-11-29)

Pages from files: `r.pages(dir, options?)` turns Vue page files into routes, on any domain or prefix, with an optional
`load()` export; explicit routes win.

### Features
- **http, vue:** pages from files (decision D19). `r.pages('docs', { domain, prefix, as, middleware })` in a routes
  file turns the page files under `resources/views/docs` into GET routes: `index.vue`, `guides/[slug].vue` →
  `/guides/:slug`, `files/[...path].vue` → a catch-all, `(group)` folders, `_partials` ignored; names from the path
  (`docs.guides.slug`). An optional `load()` export in the page gives its props (or a redirect, or a 404); params
  and data are filtered to the props the page declares. An explicit route for the same path wins, wherever it is
  declared. `cslug routes` shows `page views/…` (`--all`: shadowed pages too).
- **http:** named catch-all segments (`/files/*path` → `params.path`), filled by `route()` with their slashes.
- **vue:** under `cslug dev`, adding, deleting or moving a page file updates the routes without a restart;
  `PageContext<'slug'>` types a page's parameters.

## 0.20.0 (2026-11-29)

Live validation, cslug's Precognition: server checks per field, `authorize()` on validators, test helpers, and
`createForm()`, a form client without a framework.

### Features
- **validation, http:** live validation (decision D18, Laravel's Precognition). A Validator's `after()` now runs as
  soon as the asked fields pass (`after(data, fail, { only })`), so "email already taken" shows while the rest of the
  form is empty; `authorize({ user, request })` on a Validator (false → 403, live and on submit);
  `ctx.request.liveValidation` for middleware with side effects; `X-Cslug-Validated: 1` on the 422 too;
  `Vary: X-Cslug-Validate` on routes with `.validates()`.
- **testing:** `.liveValidate(fields?)`, `assertLiveValid()`, `assertLiveInvalid({ field: message })`.
- **validation:** `createForm()` from `@cslug/validation/form`: forms in the browser without a framework (submit,
  422 mapping, live validation, `subscribe()`); `send`, `http`, `csrfHeaders` moved there (still exported by
  `@cslug/vue`).
- **vue:** `useForm` is built on `createForm()`: `isValidating(field)`, `validateFiles()`, `setValidationTimeout()`,
  `validate(fields, { onSuccess, onValidationError })`.

### Fixes
- **vue:** live validation: a slow older answer no longer overwrites a newer one (each round aborts the previous
  one), and a submit cancels pending checks so their answers cannot overwrite the submit's errors.
- **validation:** during a partial live check, an `after()` that throws on a missing field is ignored (the submit
  runs it with everything).

## 0.19.0 (2026-11-29)

`@cslug/flags`: feature flags (sticky rollouts, A/B variants, per-user values, flags in views and islands), and
`sharePageData()` in `@cslug/vue`.

### Features
- **flags:** new package `@cslug/flags`, feature flags (decision D17). `defineFlag('new-checkout', (user) =>
  percentage(user, 10))` in `app/flags.ts`; `await flags.active(NewCheckout)` for the signed-in user (or
  `value(flag, scope)`, `for({ type: 'team', id })`); the first answer per scope is stored in `cslug_flags` (memory
  without a database) and remembered for the request; `load()` reads many scopes in one query; `activate`,
  `deactivate`, `set`, `activateForEveryone`, `forget`, `purge`; sticky `percentage()` and `variant()`; global
  switches; the `flag()` middleware (404, 403 or a redirect); `FlagResolved`, `FlagUpdated`, `FlagsPurged`; a `flag`
  kind in `/_inspector`; `fakes: ['flags']`.
- **flags:** in views and islands: `config/flags.ts` `share` lists the flags resolved for the user on every page;
  `useFlag()`, `useFlagActive()` and `<Flag>` from `@cslug/flags/vue` (islands name a flag and import only its
  type). `cslug add flags` (config, `app/flags.ts`); guide 31.
- **vue:** `sharePageData(key, (ctx) => value)`: data for every page from a package or the app, read with
  `sharedData(key)` in server components and islands (`useRequest().shared`, `pageData().shared`).

## 0.18.0 (2026-11-29)

Realtime: WebSockets and full server-sent events in `@cslug/http`, a `PubSub` contract (Redis across processes),
and `@cslug/realtime` (channels, resuming, `useChat` and `useChannel` for the browser).

### Features
- **realtime:** new package `@cslug/realtime` (decision D16): channels for browsers over server-sent events
  (`/realtime/sse?channels=a,b`) or a WebSocket (`/realtime/ws`). Channels are declared in `routes/channels.ts`
  (`defineChannels`: `public`, `private` with an authorizer that gets the signed-in user); `Realtime.channel(name)
  .send(event, data)` or `.stream(asyncIterable)` from any process (core's `PubSub`, Redis across processes);
  recent messages kept per channel (a Redis stream, or memory) so a reconnecting client resumes from
  `Last-Event-ID`; whispers (client events) on private channels; per-connection limits; `ClientSubscribed` /
  `ClientUnsubscribed`; a `realtime` kind in `/_inspector`; `fakes: ['realtime']`.
- **realtime:** the browser side. `@cslug/realtime/vue`: `useChat({ url })` (posts a message, appends the reply as
  it streams, `stop()` aborts it and the server stops) and `useChannel(name, { transport })` (`on`, `whisper`,
  `last`, `status`, `denied`); `@cslug/realtime/client`: `connect()` (one connection per page, reconnects with
  backoff and resumes from the last id), `streamPost()`, `readSse()`. `cslug add realtime` (config,
  `routes/channels.ts`); guide 30.
- **http:** WebSockets. `return websocket({ open, message, close }, { data })` upgrades a request after the route's
  middleware (`auth()`, `throttle()`); handlers run in a context of their own; `http.websocket` sets the idle
  timeout and the maximum payload; `stop()` closes sockets (1001). Under `testApp()` such a route answers 426.
- **http:** `sse()` sends `sseEvent({ event, data, id, retry })`, a heartbeat comment (15 s), optional `done` and
  `error` events, the right headers; it pulls its source in the request's context and calls its `return()` when the
  client leaves. `request.lastEventId()`. `stop()` ends open streams instead of waiting for them.
- **core:** `PubSub` contract (`publish(topic, message)`, `subscribe(topic, handler)`) with `MemoryPubSub`;
  **redis:** `RedisPubSub`, bound by `RedisProvider` (`pubsub.driver: 'memory'` keeps it in-process), so a worker
  can reach the web processes.

### Fixes
- **http:** `stop()` no longer waits for its whole timeout when Bun's graceful stop hangs (it does once a WebSocket
  was closed by the server): once no request is being handled, open bodies get one second, then the server closes.

## 0.17.0 (2026-11-29)

`@cslug/billing`: subscriptions and payments with Stripe (Checkout, the customer portal, webhooks kept in sync),
without the Stripe SDK.

### Features
- **billing:** new package `@cslug/billing`, subscriptions and payments with Stripe (decision D15). Stripe Checkout
  and the customer portal are the payment pages (`billing.checkout(user, { prices, trialDays })`,
  `billing.portal(user, { returnUrl })`); subscriptions are kept in `cslug_billing_*` tables from Stripe's webhooks
  (a route at `/billing/webhook`, signatures with rotation, exactly once through the webhook inbox, each
  subscription read again from Stripe so late events cannot win). `subscription(user)` with `active()`,
  `onTrial()`, `onGracePeriod()`, `pastDue()`, `ended()`, `hasPrice()`; `subscribed(user)`; `invoices(user)` as
  `Money`; events `SubscriptionCreated`, `SubscriptionUpdated`, `SubscriptionCanceled`, `PaymentSucceeded`,
  `InvoicePaid`, `PaymentFailed`; `cslug billing:sync`. Written on `fetch`, no Stripe SDK.
- **billing:** `subscribed(name?, { price?, redirect? })` middleware (a redirect, or 402 for JSON);
  `fakes: ['billing']` (`subscribe()`, checkout subscribes at once, `assertCheckout()`, `assertPortal()`,
  `setInvoices()`); `stripeHeaders(event)` to post signed events in tests; `cslug add billing`; guide 29.

## 0.16.0 (2026-11-29)

`@cslug/oauth`: social login with GitHub, Google, Apple, Microsoft and five more providers, linked accounts and
sign-in through `@cslug/auth`.

### Features
- **oauth:** new package `@cslug/oauth`, social login (guide 28). `oauth.driver('github').redirect(ctx)` sends the
  user to the provider; `await oauth.driver('github').user(ctx)` in the callback returns who signed in (`id`,
  `email`, `emailVerified`, `name`, `nickname`, `avatar`, tokens). Built in: GitHub, Google, Apple, Microsoft,
  GitLab, Discord, Facebook, LinkedIn, X; others with `defineProvider()`. PKCE, a single-use encrypted state cookie,
  OpenID Connect ID tokens verified against the provider's keys, Apple's `form_post` and client-secret JWT.
  `userFromToken()` and `userFromIdToken()` for mobile sign-ins. `fakes: ['oauth']` in tests. `cslug add oauth`.
- **oauth:** `SocialLogin.login(ctx, person, { create })` signs the person in through `@cslug/auth`: a linked
  account, else the user with the same email when the provider verified it, else `create()`; a signed-in user gets
  the account linked instead. Two-factor authentication applies. `SocialAccounts` (`cslug_social_accounts`, tokens
  encrypted): `forUser`, `link`, `unlink`, `token`. Events `SocialAccountLinked`, `SocialAccountUnlinked`,
  `SocialLoginSucceeded`, recorded in the audit log by `@cslug/security`.
- **http:** `csrf.except` in `config/http.ts`: `routes/web.ts` paths that another site POSTs to (Sign in with
  Apple's callback).

## 0.15.0 (2026-11-29)

`@cslug/inspector`: a development-only recorder and dashboard at `/_inspector`, fed by core's new
`Instrumentation`.

### Features
- **inspector:** new package `@cslug/inspector`, a development-only recorder and dashboard (guide 27). It runs only with
  `APP_ENV=development` and does nothing in any other environment. It records requests, exceptions, queries, log
  lines, events, jobs, scheduled runs, mail, notifications, cache operations, outgoing `fetch` calls, views and AI
  runs, each with the request or job it belongs to, redacted, in `.cslug/inspector.sqlite` (shared by the
  processes of `cslug dev`). `cslug inspector:clear`, `cslug inspector:prune`. `cslug add inspector` lists the
  provider first. The dashboard at `/_inspector` (no build step, every preset): entries by kind, live updates,
  filters, each request with everything it caused, job → dispatching request, mail previews in a sandboxed frame,
  copy as cURL, pause and clear.
- **http:** while something observes `Instrumentation`, a request's payload is reported even when the action never
  read it.
- **core:** `Instrumentation`: packages report what they do, in full, for development tools (`observe(fn)`,
  `report(kind, data)`; the data closure runs only when something observes, so production pays one boolean check).
  Each observation carries its unit of work (`requestId`, `jobId`, `originRequestId`, `traceId`, `userId`, `role`).
  `EventBus.emit` reports events.
- **http:** requests (headers, query, payload, response headers and text bodies up to 64 KB) and exceptions of
  every status are reported.
- **database:** every query with its SQL, parameters, duration, row count and error.
- **queue:** dispatches, processed / retrying / failed runs (in the job's batch, with the dispatching request), and
  scheduled runs.
- **mail, notification, ai:** rendered mail, notification deliveries and their outcome, AI runs with their messages.

## 0.14.0 (2026-11-28)

HTTPS for local development: `cslug serve` takes a certificate, and `cslug dev:cert` makes a trusted one with
mkcert.

### Features
- **http:** HTTPS in the server for local development. `HttpKernel.listen({ tls: { cert, key } })`; `cslug serve`
  (and so `cslug dev` / `cslug start`) takes the certificate from `--tls-cert` / `--tls-key`, else `http.tls`, else
  `TLS_CERT` / `TLS_KEY`. `tlsFiles()` and the `TlsFiles` type are exported.
- **cli:** `cslug dev:cert myapp.test,*.myapp.test`: a certificate from mkcert's local CA (trusted by the system and
  the browsers) in `storage/certs/`, with `TLS_CERT`, `TLS_KEY` and `APP_URL` written to `.env`. Refuses a
  wildcard directly under a top-level domain (`*.test`), which browsers reject.

## 0.13.1 (2026-11-28)

A new app always gets the latest release.

### Fixes
- **create-cslug:** a new app always gets the latest release. `bun create cslug` could run a `create-cslug` that Bun
  had cached long ago (one user got 0.4.1), pinning the app to that old version; the scaffolder now asks npm for the
  latest release and runs it instead when it is newer. `--no-update-check` skips this.

## 0.13.0 (2026-11-28)

Each app renders its own errors: handlers in `app/exceptions/` (HTML and JSON) and error views by convention
(`resources/views/errors/<status>.vue`); the guides import everything they use and gain setup and reference
sections.

### Error pages and handlers
- **http:** error handlers in `app/exceptions/` (found at boot): `ErrorHandler` classes with `static handles`
  (error classes, statuses, `'4xx'`, `'5xx'`, `'*'`; the nearest class wins) and `html()` / `json()` / `report()`;
  a form's `ValidationError` still goes back to the form. `ExceptionHandler.use()`, `pages()`, public `problem()`.
  `cslug make:exception`.
- **vue:** error views by convention: `resources/views/errors/<status>.vue`, else `4xx.vue` / `5xx.vue`, for
  browsers, with `status`, `code`, `title`, `requestId` (and `detail` / `stack` for 5xx in development).
- **create-cslug:** `--web` apps ship `errors/404.vue`, `403.vue` and `500.vue`, rendered by the convention (the
  hand-written 404 hook is gone).

## 0.12.0 (2026-11-28)

Every generator the guides describe: `make:job`, `make:mail`, `make:notification`, `make:policy`, `make:view`,
`make:component`, `make:agent`, `make:tool`, and `make:crud` for a whole resource.

### Generators
- `make:job` (queue), `make:mail` with its Vue template (mail), `make:notification` (notification),
  `make:policy` (auth), `make:view` and `make:component` (vue), `make:agent` and `make:tool` (ai).
- `make:crud Claim` (cli): a resource owned by the signed-in user, from table and migration to repository,
  validator, policy, resource controller, four views and a feature test; needs the `--web` preset.
- core: `defineGenerator()`, so a package declares its generators from its own stubs.
- `check:create` runs every generator in a scaffolded app, which must typecheck, build and pass its tests.

## 0.11.1 (2026-11-28)

Fixes: listeners run in every process, `make:test` file names, the web template's 404 page; the guides are
complete and checked against the code (guide 26 is new).

### Fixes
- **core:** `Application.start()` imports `app/listeners/`, so `@listener` classes run in every process. Before, only
  queue workers imported the folder, and a synchronous listener never ran for events emitted in web requests.
- **cli:** `cslug make:test Claims` writes `tests/claims.test.ts` (it wrote `claims-test.ts`, which `bun test`
  skips).
- **create-cslug:** `--web` apps render `resources/views/errors/404.vue` for unknown pages (it was never used);
  API clients still get the JSON problem.

## 0.11.0 (2026-11-28)

State machines (`states()`, `repo.transition()`) and durable workflows with sagas (`@cslug/workflow`).

### @cslug/workflow (new)
- Durable workflows (guide 25, decision D13): `Workflow` classes with `run(ctx, input)` replayed from a journal in
  PostgreSQL; `ctx.step` (once, in a transaction with its journal entry, retried after a backoff without holding a
  worker), `sleep` / `sleepUntil`, `waitFor(Event, match, { timeout })`, `waitForSignal(name)`, `now()`, `uuid()`.
- `Workflow.start(input, { id })` (idempotent, durable inside a transaction), `workflows.signal()`, `find()`,
  `cancel()`; one resume at a time per run; `workflow.nondeterministic` when the code no longer matches a run.
- Sagas: `step(name, fn, { compensate })`; when a run fails, the finished steps' compensations run last first, each
  once and retried (`compensating` → `compensated` or `compensation_failed`). `cancel()` compensates the same way
  (`cancelling` → `cancelled`).
- Operations: `workflow:list`, `workflow:show`, `workflow:retry` (from the failed step or compensation),
  `workflow:cancel`, `workflow:prune`; `cslug describe workflows`; a span per step that runs; audit entries with
  `@cslug/security`.
- `cslug add workflow`.

### @cslug/testing
- `fakes: ['workflows']` → `t.workflows` (`WorkflowFake`): `runUntilIdle()` resumes runs and fast-forwards the test
  clock over sleeps, retries and timeouts; `assertStatus()`.

### @cslug/core
- `states(transitions, { name, onEnter, onLeave })`: a state machine in plain TypeScript (`values`, `type`, `is`,
  `can`, `next`, `final`, `assert` → 409 `<name>.invalid_transition`, `transition()` running the hooks). A target
  that is not a state is a type error.

### @cslug/database
- `repo.transition(id, 'status', Status, 'paid', fn?)`: lock the row, return it unchanged when it is already there,
  check the move, update and run the hooks and `fn`, in the ambient transaction or one of its own. Guide 00's escrow
  example uses it.

## 0.10.0 (2026-11-28)

`@cslug/security`: CSP nonces, an IP filter and per-IP limit, `security.txt`, account lockout, the breached-password
check and an audit log (the second half of the security work).

### @cslug/security (new)
- `csp()`: a Content-Security-Policy with a new nonce per request (`ctx.nonce`), on error responses too; directives
  replaced or removed from `config/security.ts`, report-only mode, `upgrade-insecure-requests` in production.
- `ipFilter({ allow, deny })` with addresses and CIDR ranges (IPv4 and IPv6), globally or on a group; `ipInRange()`.
- `ipLimit()`: one rate limit over every request from an IP (`limit: '600/min'`), health checks excepted.
- `/.well-known/security.txt` (RFC 9116) from `securityTxt`.
- Account lockout per email on `@cslug/auth`'s login events: 423 `security.account_locked`, `AccountLocked` event,
  `Lockout.unlock()`.
- `notBreached()` for `refineAsync`: HaveIBeenPwned's range API (k-anonymity, padded), fails open;
  `BreachedPasswords.fake()` for tests.
- Audit log (`cslug_audit_log`, `Audit.record()` in the ambient transaction, `for()`, `byUser()`), auth events
  recorded, `cslug audit:prune`.
- `cslug add security`. Guide 24.

### @cslug/http, @cslug/vue
- `ctx.nonce`: the request's CSP nonce. `<Assets>` puts it on its `<script>` and `<style>` tags, the component
  styles and the `cslug dev` client; `useRequest().nonce` for your own inline tags.

### CI
- `bun audit --audit-level=high` on every build.

## 0.9.0 (2026-11-28)

Encryption with `APP_KEY` rotation and auth events (the first half of the security work), and hot module
replacement for islands under `cslug dev`.

### @cslug/core
- `Encrypter`: encryption (AES-256-GCM, same `v1.` format) and HMAC signatures with `APP_KEY`, and key rotation:
  values and signatures made with a key in `APP_PREVIOUS_KEYS` still decrypt and verify. `safeEqual`, `hmac`.

### @cslug/database, @cslug/http, @cslug/auth, @cslug/storage
- Encrypted columns, signed URLs, magic links and two-factor secrets use the app's `Encrypter` (one
  implementation instead of three), so they survive a key rotation. `cslug db:reencrypt` moves encrypted columns
  to the new key.
- `@cslug/auth` emits events: `LoginAttempting` (a listener can refuse the attempt), `LoginSucceeded`,
  `LoginFailed`, `LoggedOut`, `TwoFactorEnabled`, `TwoFactorDisabled`, `RecoveryCodesRegenerated`, `TokenCreated`,
  `TokenRevoked`.

### @cslug/vue, @cslug/cli
- HMR under `cslug dev`: editing an island's template re-renders it in place with its state kept; a script change
  remounts just that component; component styles and stylesheets are swapped without a reload; pages that did not
  render the changed component are left alone. Over the existing SSE channel (no WebSockets). `cslug dev --no-hmr`
  reloads pages instead. Production builds are unchanged.
- Fixed: under `cslug dev`, an edited server template (view, layout) kept rendering the old version until the
  process restarted (`bun --watch` does not see `.vue` files); it is now recompiled on save. Idle live-reload
  connections get a heartbeat so they are not dropped (which reloaded the page).
- `@cslug/http`: files from `public/` carry an ETag (size and exact mtime), which takes precedence over
  `If-Modified-Since`. A file rewritten within the same second (a dev rebuild) was answered 304 and the browser
  kept the old version.

### @cslug/cli, create-cslug
- `cslug key:rotate [--write]`. New apps declare `APP_PREVIOUS_KEYS` (a secret) and pass it as
  `app.previousKeys`.

## 0.8.0 (2026-11-27)

Observability: log targets and request → job correlation, tracing and metrics contracts in core with every package
instrumented, and the new `@cslug/telemetry` (OpenTelemetry export, `/metrics`).

### @cslug/telemetry (new)
- Records the spans and metrics cslug's packages report and exports them, with log lines (opt in), to any
  OpenTelemetry collector over OTLP/HTTP JSON: batched, bounded, flushed at shutdown, never throwing into the app;
  `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_HEADERS` honoured.
- Sampling (`sampleRate`; continued traces follow the caller; failed spans always exported); resource attributes
  (service, version, instance, environment, role).
- `GET /metrics` in Prometheus format: loopback only by default, a bearer token or IPv4 ranges otherwise.
- `cslug add telemetry`; guide 23 (Observability).

### @cslug/core
- Logger targets: `stdout`, `stderr`, `file` (daily files with `{date}` and `keep`), `custom`, each with its own
  level and format; `LOG_LEVEL` / `LOG_FORMAT` defaults; the process role (`CSLUG_ROLE`) on every line; children
  share their parent's targets; `originRequestId`, `traceId` and `spanId` from the context.

- `Logger.addTarget()`; `BasicTracer` `sampleRate`.
- `Tracer` and `Metrics` contracts (no-op by default; `@cslug/telemetry` will bind real ones), W3C `traceparent`,
  `BasicTracer` / `BasicMetrics` for tests. Spans set `traceId` / `spanId` in the context, so logs carry them.

### Instrumentation (no-op until telemetry is installed)
- http: a server span per request, named after the route, continuing an incoming `traceparent`;
  `http.server.request.duration`.
- queue: `publish` and `process` spans (the job's span is a child of its dispatch); `messaging.process.duration`,
  waiting jobs and oldest job age.
- database: a span per query (operation and table, never values); `db.client.operation.duration`.
- ai: spans for the run, each model call (tokens) and each tool call.

### @cslug/queue
- Jobs record their origin (the request, schedule or command that started the work, and its trace); job log lines
  carry `originRequestId`, kept through jobs that dispatch jobs.

### create-cslug
- New apps (and the starter kit) have `config/log.ts`: readable logs in development, JSON in production.

## 0.7.1 (2026-11-27)

Scaffolded apps handle two-factor logins; the starter kit no longer ships a Dockerfile.

### create-cslug
- The `--web` and `--full` apps handle two-factor logins: after the password, a user with 2FA goes to `/two-factor`
  (`TwoFactorChallengeController`, `auth/two-factor.vue`) and is signed in by an app code or a recovery code;
  the starter kit too (English and French). Starter-kit `Dockerfile` and `railway.json` removed.

## 0.7.0 (2026-11-27)

Forms without page reloads in `@cslug/vue`: `useForm` callbacks and progressive enhancement, an `http` client, live
validation (in the browser and against the route), and API routes callable from the app's own pages with the session.

### @cslug/vue
- `useForm(initial, callbacks)`: Inertia-style callbacks (`onBefore`, `onStart`, `onProgress`, `onSuccess`,
  `onError`, `onCancel`, `onFinish`, on the form and per call); `form.submit(event)` reads the `<form>`'s action and
  method, so a plain form is enhanced after hydration; a server `redirect()` is followed; `cancel()`, `isDirty`,
  `hasErrors`, `wasSuccessful`, `recentlySuccessful`, `progress`, `transform`, `setError`, `reset(...fields)`,
  `defaults()`; `File` values are sent as multipart with upload progress.
- `http.get/post/put/patch/delete`: requests that are not forms, with the same CSRF, JSON and error handling.
- Live validation: `form.validate(field, $event?)` checks fields in the browser with the server's `v` schema
  (`schema`), on the server with a validate-only request (`validate: 'server'`, debounced, files left out), or both;
  `validating`, `touched`, `touch`, `valid`, `invalid`.

### @cslug/http
- `redirect()` answers `204` + `X-Cslug-Redirect` to requests from `useForm` / `http` (`X-Cslug-Request: 1`), so
  one controller serves plain forms and islands.
- `http.api.stateful` (and `statefulApi()`): requests from the app's own pages (Origin, Referer or
  `Sec-Fetch-Site: same-origin`) get the session and CSRF on `routes/api.ts`, so islands call API routes as the
  signed-in user; other clients keep API tokens.
- `.validates(schema)` on a route: validate-only requests (`X-Cslug-Validate`) run its middleware and that schema,
  answer 204 or 422 for the asked fields, and never call the handler.

## 0.6.1 (2026-11-27)

TOTP two-factor authentication in `@cslug/auth`.

### @cslug/auth
- Two-factor authentication (TOTP, RFC 6238): `TwoFactor` (`enable` → secret + `otpauth://` URI, `confirm` →
  recovery codes, `verify`, `disable`, `regenerateRecoveryCodes`), stored in `cslug_two_factor` (secret encrypted,
  recovery codes hashed, no code accepted twice). `auth.attempt()` and the new `auth.beginLogin(user)` leave a 2FA
  user waiting for `auth.completeTwoFactor(code)` (`auth.twoFactorPending`); failed codes are throttled.

## 0.6.0 (2026-11-27)

`@cslug/search`: full-text search over any table and document indexes on PostgreSQL, multilingual and
accent-insensitive, with semantic and hybrid search through pgvector; embedding drivers and search tools for agents
in `@cslug/ai`; generated and hidden columns and index methods in `@cslug/database`.

### @cslug/search (new)
- `searchable(weights, { language, unaccent })`: a hidden generated `tsvector` column, weighted `A`–`D`, in one
  language or one per row (a language column), accent-insensitive through `cslug_<config>` configurations.
- `search(repoOrQuery, term, options)`: ranked web-search queries (phrases, `-without`, `or`), HTML-safe highlights,
  typo tolerance (pg_trgm), per-language queries; composes with `where` and `paginate`.
- `SearchProvider` and its migration (`unaccent`, `pg_trgm`, the configurations); `cslug add search`.
- `searchIndex(name, { languages, documents })`: documents that are not rows, in `cslug_search_documents`
  (`upsert`, `remove`, `clear`, ranked `search` with metadata filters, highlights and typos, as a page);
  `cslug search:reindex [index]` refills indexes from their source and removes stale documents;
  `removeWhere(metadataFilter)`.
- Semantic and hybrid search: `searchIndex(name, { semantic: true })` embeds documents on upsert (only when their
  text or the model changed) with the app's `Embedder`, into `cslug_search_embeddings` (pgvector, opt in with
  `search.vectors: true`); `search(term, { mode: 'semantic' | 'hybrid', minSimilarity })`, hybrid by reciprocal
  rank fusion. `Embedder` contract and `FakeEmbedder`. `cslug add search` writes `config/search.ts`.

### @cslug/database
- Generated columns: `.generatedAs((c) => sql)` (`generated always as (…) stored`), never written by inserts or
  updates; the differ creates them and follows expression changes (`set expression`, PostgreSQL 17+).
- Hidden columns: `.hidden()` keeps a column out of selects and `Row`. `custom<T>(sqlType)` for any type.
- Indexes with an access method and operator classes: `t.using('gin', 'search')`,
  `t.using('gin', ['name', 'gin_trgm_ops'])`, created and compared by the differ.
- Query: `orderBySql(sql)` and typed computed values with `selectSql(name, sql)`.

### @cslug/ai
- Search tools: `searchTool(index, options)` lets an agent search a `@cslug/search` index (plain-text snippets);
  `ai.recall` keeps stored conversations' messages in an index and `recallTool()` searches the current owner's
  earlier conversations only. Agents' `tools` accept tool objects.
- Embeddings: `ai.embeddings` (`voyage` with `input_type` per purpose, or any `openai-compatible` `/embeddings`)
  binds @cslug/search's `Embedder`; calls are charged to the daily budget; `fakes: ['ai']` swaps it for a
  `FakeEmbedder`.
- Prompts: `{{ trip.circuit.name }}` reads nested values, objects and lists are written as JSON, and
  `{{ language | English }}` gives a default; `ai:prompts` marks variables with a default (`language?`).
- `instructions` can be a function of the run's context (sync or async) returning a string or a `prompt(...)`.

## 0.5.0 (2026-11-27)

`@cslug/ai`: agents, tools, MCP, conversations, fixtures and evals, a daily budget; and two tools for coding agents
in every app, `cslug mcp:dev` and `cslug agents:sync`.

### @cslug/cli
- `cslug mcp:dev`: a development MCP server (stdio) for coding agents, in every app: `describe`, `routes`,
  `tables`, `query` (read-only), `logs`, `last_error`, `run_test`, `docs_search`. Refused in production.
- `cslug dev` also writes what its processes print to `.cslug/dev.log` (JSON lines), which `mcp:dev` reads.
- `cslug agents:sync`: writes the generated sections of AGENTS.md (packages and docs, rules, folders, commands,
  routes and tables, tools) between markers, keeping the hand-written text; `--check` for CI.

### @cslug/core
- The MCP server protocol moves here (`handleMcpMessage`, `serveMcpStdio`, `McpTool`, `MCP_VERSIONS`), shared by
  `@cslug/ai` and `cslug mcp:dev`; `@cslug/ai`'s `handleMcp` and `MCP_VERSIONS` are unchanged.

### @cslug/ai
- MCP: `@mcp()` exposes tools at `POST /mcp` (streamable HTTP, API-token abilities, Origin checked) and with
  `cslug mcp:serve` (stdio); protocol 2026-07-28 and the `initialize` versions back to 2025-03-26.
  `mcp('server').tools([...])` gives an agent another server's tools (HTTP or stdio).
- `Agent` (`model` or a role, `instructions`, `output`, `tools`, `maxSteps`, `effort`): `run()` with structured output
  parsed and validated by the `v` schema, a tool loop (inputs validated, errors returned to the model), `stream()`.
- `Tool`, `prompt()` (Markdown files with `{{ variables }}`), `sse()` for streaming to the browser.
- Providers over `fetch`: Anthropic Messages API (prompt caching, structured output, server-side refusal
  fallbacks, streaming with tool use) and OpenAI-compatible chat completions.
- `fakes: ['ai']` → `t.ai` (`respond`, `assertRan`); `cslug add ai`; `cslug ai:prompts`.
- Recorded fixtures: `t.ai.fixture(Agent, 'name')` replays `tests/fixtures/ai/name.json`; `cslug ai:record` runs
  tests against the real provider and writes the missing ones (`--all` re-records); `cslug ai:eval [folder]` runs them
  through the real model and reports schema failures and diffs.
- Daily budget: `ai.budget: { perDay: { usd }, alertAt }`, each call charged at the model's estimated price (cache
  reads and writes included), kept in the cache; `AiBudgetError` once spent, `AiBudgetAlert` event at `alertAt`.
  `ai.result()` gives a run's raw answer, usage and cost.
- Conversations: `run` / `result` / `stream` take `history` (a previous result's `messages`) and results return
  `messages`, tool rounds and provider blocks included. `stream()` returns an `AiStream` whose `result` settles
  once read. The Anthropic driver caches the conversation automatically after the system prompt.
- Stored conversations with @cslug/database: `Conversations` (`start`, owner-checked `find`, `list`) and
  `Conversation` (`send`, `stream`, `messages`, `update`, `delete`), with concurrent turns refused (409) and
  server-side compaction on the models that have it (`compact` agent setting). Every run is recorded in
  `cslug_ai_runs` (tokens, estimated cost, status; `ai.runs: false` to turn off). `cslug add ai` mentions
  `cslug migrate`.

## 0.4.1 (2026-11-27)

Apps created with `bun create cslug` type-check out of the box.

### @cslug/testing
- Fix: an app that does not install every optional package (an `--api` app without vue, a `--web` app without
  queue or mail) failed `typecheck` with "Cannot find module" inside `@cslug/testing`. The optional packages' types
  now come from a `.d.ts` (which `skipLibCheck` lets degrade to `any`) and their runtime imports from
  `importOptional()`.

### Tooling
- `bun run check:create` installs the packages into each scaffolded app as npm does (copied, without the
  repository's dev dependencies) and runs the app's own `cslug`, so a missing optional package is caught.

## 0.4.0 (2026-11-27)

Starting and growing an app (milestone M9, first part): `bun create cslug`, `cslug add`, `describe`, `repl`, the
migration differ and `db:shell`.

### @cslug/database
- `cslug db:shell [-c sql]`: `psql` on the app database, the password through `PGPASSWORD`.
- The table differ: `cslug make:migration --from-tables` writes the SQL that brings the database to `app/tables/`
  (up and down; renames asked; data-losing changes flagged with `-- review:`), `cslug db:diff` shows it.
  `loadTables`, `tableSpec`, `introspect`, `diffSchemas`, `renameCandidates`, `migrationSql`.

### @cslug/cli
- `cslug describe [section] [--json]`: routes, tables, jobs, schedules, providers, config keys; providers contribute
  sections with `this.describe(name, fn)` (core: `DESCRIBE`, `DescribeSection`, `app.providers`).
- `cslug repl`: TypeScript, top-level `await`, declarations kept between lines, tables and repositories in scope.
- `cslug add <names>` (`queue`, `mail`, `storage`, `notification`, `webhook`, `tailwind`): installs the packages at
  the CLI's version, adds their providers and config files, the worker and scheduler for `queue`; idempotent.

### create-cslug
- `bun create cslug <dir>` with presets `--api`, `--web` (default) and `--full`, plus `--tailwind`; writes `.env`
  with a fresh `APP_KEY`, pins every `@cslug/*` package to the release version, runs `bun install` and `git init`.
- Each preset is checked in CI: scaffolded, typechecked, built and tested (`bun run check:create`).

## 0.3.0 (2026-11-27)

The MVP's remaining packages (milestone M8): storage and notifications.

### @cslug/notification
- `Notification` (`via(to)`, `to<Channel>(to)`) and `Notifier.send` / `sendMany`; recipients are any object
  (`recipient(row, fn)` for explicit routes); messages are built in the recipient's locale.
- Channels: `mail` (through the Mailer, queued), `database` (`cslug_notifications`), `whatsapp` and `sms` with `log`
  and `manual` drivers, custom channels with `extend()`.
- One job per delivery (`cslug.notification`), after COMMIT; delivery records in `cslug_notification_deliveries`.
- `fakes: ['notify']` → `t.notify` (`assertSentTo`, `assertNotSentTo`, `assertNothingSent`).

### @cslug/mail
- `mailer.to(…).queue(mailable)`: queued even if the mailable is not.

### @cslug/storage
- `Storage` with `local`, `s3` (`Bun.s3`, any S3-compatible service) and `memory` disks from `config/storage.ts`.
- `putFile(dir, file)`: generated `dir/<uuidv7>.<ext>` key, extension from the sniffed bytes; keys can never leave
  the disk.
- `signedUrl` (with `download` file name) and `signedUploadUrl` + `verifyUpload` for direct browser uploads; on a
  local disk the app serves them at `/_storage/:disk`.
- `fakes: ['storage']` → `t.storage` (`assertExists`, `assertMissing`).

### @cslug/core
- Re-exports `sniffType` and `parseSize` from validation.

## 0.2.0 (2026-11-27)

Background work and email (milestones M6–M7): queue and scheduler, webhooks, mail; the starter kit runs end to
end.

### @cslug/queue
- `Job` with typed payloads, `tries`, `backoff` (`Job.exponential`), `timeout`, `failed()`, `Job.schema()`.
- `dispatch()` with `delay`, `at`, `onQueue`, `priority` (three bands), `unique`, `tries`, `immediately`; held until
  COMMIT inside a transaction and dropped on rollback.
- Redis Streams engine: consumer groups, delayed set promoted in Lua, atomic ack/retry/fail, lease renewal while a
  job runs, takeover of a dead worker's jobs (`XAUTOCLAIM`), graceful stop on SIGTERM.
- Failed store with retention; `queue:work`, `queue:failed`, `queue:retry`, `queue:forget`, `queue:clear`,
  `queue:stats`; workers discover `app/jobs/` and `app/listeners/`.
- Queued `@listener`s run as jobs.
- Scheduler: `defineSchedule` in `routes/schedule.ts`, own cron parser with time zones, frequency helpers and
  filters, once-per-tick locks across instances, no overlap, `catchUp('once')`, run history; `schedule:work`,
  `schedule:run`, `schedule:list`, `schedule:history`, `schedule:test`.
- `.durable()`: the outbox table `cslug_queue_outbox` (when `@cslug/database` is installed), relayed at COMMIT and by
  workers. `Queue.chain()`, `Queue.batch().then().allowFailures()`, `Job.with()`. Per-queue `rateLimit`.
  `queue:health`.

### @cslug/mail
- `Mailable` (`subject`, `view`, `html`, `text`, `attach`, …), rendered in the recipient's locale: Vue views through
  `renderStandalone`, CSS inlined (HTMLRewriter, specificity order), text part derived, MIME with attachments.
- `Mailer.to(…).locale(…).send()` / `sendNow()`; queued mail is rendered at send time and queued as `cslug.mail`
  (after COMMIT); without the queue it is sent after COMMIT in-process.
- Transports: own SMTP client (STARTTLS, implicit TLS, AUTH PLAIN/LOGIN), Resend, Postmark, Brevo, log, array.
- `cslug mail:preview` (mailables with `static preview()`); `MailFake` for `fakes: ['mail']`.
- The text part drops hidden preheader text and breaks lines at block openings too.

### @cslug/vue
- The `.vue` loader accepts several app roots in one process (test suites); each file compiles against its own.
- `onView()` hook; `useRequest().user` typed as `AuthUser | null`; asset build errors say which file made the import.

### Starter kit
- Runs: typechecks with `vue-tsc`, 14 feature tests, and an end-to-end test in real processes (migrate, build,
  `cslug start`, register, add a todo, run the reminder, the email arrives in Mailpit). `bun run check:starter`.

### Code quality
- `@cslug/http`: `Session.available` (false on the placeholder of a route without `session()`), used by auth and
  vue instead of comparing class names.
- `@cslug/auth`: its dependencies are registered in the container (no property on the application object);
  `UserSource` declares the optional `update()` it uses to store a rehashed password.
- Doc comments on the exports whose behaviour is not obvious from their name.

### @cslug/testing
- `t.auth.check()` / `t.auth.user()`, `t.tokens.create()`, `assertView(View, fn)`, `assertIsland(name, props)`.
- Fakes listed in `testApp({ fakes })` are typed as present; `.json()` writes carry the CSRF token like an
  island; `t.db.count/assertDatabaseHas` accept `@cslug/database` operators.

### @cslug/auth
- `gate` shortcut (`gate.define(…)`, as in guide 15) and `userSource(app)`.

### @cslug/webhook
- `verifySignature(name | fn)`: HMAC (sha1/256/512) over the raw body, constant-time comparison, `{timestamp}`
  formats with a tolerance; `signWebhook()` for tests.
- `WebhookInbox`: exactly-once receipt (`cslug_webhook_inbox`, insert on conflict do nothing in a transaction),
  `process()`, `payload()` with validation, `replay()` (`cslug webhooks:replay`), `prune()`.

### @cslug/http
- `cslug serve --with-worker --with-scheduler`: the queue worker and the scheduler in the web process.

### @cslug/database
- `Migrator` option `packageMigrations` (default: the folders added with `addMigrations()`).

### @cslug/testing
- `fakes: ['queue']`: `QueueFake` with `assertPushed`, `assertNotPushed`, `assertPushedCount`, `assertNothingPushed`
  and `drain()`.
- `t.schedule.runDue()`: run what is due at the fake clock's time.

## 0.1.0 (2026-11-26)

First release: web apps with pages, auth and PostgreSQL (milestones M1–M5). Packages are published as
TypeScript source for Bun ≥ 1.3.14.

### @cslug/validation
- Schemas and validators with a Zod-like API and no dependencies.
- Every schema implements Standard Schema and exports JSON Schema.

### @cslug/core
- `Application`, the container with standard `@inject(A, B)`, scopes and tokens.
- Service providers with topological boot, rollback and shutdown.
- The ambient context on `AsyncLocalStorage`, with `afterCommit` hooks.
- Config and env validation, typed errors, `Clock`, `Money` (bigint minor units).
- Events, the logger with redaction, and i18n (`t`, ICU plurals, `Intl`).
- `Cache` / `Lock` / `RateLimiter` / `SessionStore` contracts with in-memory drivers, and `Command`.

### @cslug/database
- PostgreSQL on `Bun.sql`: typed tables, the `sql` tag, ambient transactions with savepoints,
  `lockForUpdate`, advisory locks.
- The single-table query builder, `Repository`, `preload`, pagination.
- SQL-file migrations with an advisory-locked runner (concurrent `migrate` runs once), plus package migrations.
- Factories, seeders, `idempotent()`, encrypted columns.

### @cslug/http
- Router (groups, names, domains, resources), middleware with group tags, `HttpContext`, `request.validate`,
  responses.
- RFC 9457 errors with request IDs, and redirect-back with form errors and old input.
- Sessions, CSRF, `throttle`, locale detection, health endpoints, graceful shutdown on `Bun.serve`.

### @cslug/testing
- `testApp()` with requests that need no port, HTTP assertions, and per-test DB isolation (rollback or
  truncate).
- `t.actingAs`.

### @cslug/cli
- The `cslug` binary and kernel. Packages can contribute commands.
- `make:*` generators, `key:generate`.
- `migrate*`, `db:seed`, `routes`.
- `serve`, `dev`, and the `start` supervisor, with SIGTERM drain.

### @cslug/vue
- Server rendering: the `.vue` loader, `view()` with layouts and slots, and islands with serialized props.
- `<Assets>`, `renderStandalone`, and the `useRequest` / `useT` / `route` composables.
- In the browser: `mountIslands`, `useForm` with CSRF, and `defineStore`.
- `Bun.build` with one chunk per island plus a manifest, and `public/` serving.
- `cslug build` and `cslug typecheck`, with dev rebuild and live reload.
- `hydrate="idle"` islands hydrate when the browser is idle, or after 2 s at the latest.

### @cslug/redis
- Connections on `Bun.redis`, a Lua script helper, and Redis drivers for `Cache`, `Lock`, `RateLimiter` and
  `SessionStore`.

### @cslug/auth
- Session and token guards, `Hash`, and `attempt` with throttling and rehash.
- Magic links (no table needed) and API tokens.
- Policies typed from their methods, gates, and the `auth` / `guest` / `ability` / `can` middleware.

### Not implemented yet
`@cslug/queue`, `@cslug/webhook`, `@cslug/mail`, `@cslug/notification`, `@cslug/storage` and `@cslug/ai`
are published as empty placeholders to keep the lockstep version. They arrive in 0.2.0 (queue, webhook, mail),
0.3.0 (notification, storage) and later (ai).
