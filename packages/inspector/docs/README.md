# @cslug/inspector

## The gate

`InspectorProvider` checks `inspectorEnabled(app)`: `config('app.env') === 'development'` and `inspector.enabled`
not `false`. Otherwise its `boot()` returns at once: nothing observes core's `Instrumentation` (so reports cost one
boolean check), no file is opened, no route is added. No setting turns it on in `test`, `staging` or `production`.

It is a regular dependency, not a dev dependency: `bootstrap/providers.ts` imports it, and a production install
without dev dependencies would fail to load the app. Installed in production, it stays inert.

## Recording

`Recorder` observes `Instrumentation` (requests, exceptions, queries, events, jobs, schedules, mail,
notifications, AI runs, reported by each package) and adds what it gathers itself:

| Kind | How |
|---|---|
| `log` | A log target at `debug` level (`Logger.addTarget`); the line's `requestId` / `jobId` place it |
| `cache` | `Cache` wrapped (`app.instance(Cache, …)` at boot): get, has, set, forget, increment, decrement, flush, remember, with key, hit or miss and ttl; never values |
| `http_client` | `globalThis.fetch` wrapped: method, URL, status, duration, headers (restored at shutdown) |
| `view` | `onView` from `@cslug/vue`, when installed: the component and its props |

Each entry is redacted (`redact()`: keys containing `password`, `secret`, `token`, `authorization`, `cookie`,
`apikey`, `cardnumber`, `cvv` and `inspector.redact`; secret headers), summarised (`describeEntry()`), and written
in batches every 250 ms, so a request never waits on the file.

Not recorded: `/_inspector`, `/__cslug/live`, `/health/`, `/favicon.ico` and `inspector.ignore.paths`, with
everything those requests did; static files; kinds missing from `inspector.watch`.

## Dashboard

`inspectorRoutes()`, registered at boot under `inspector.path` (default `/_inspector`), outside the web group (no
session, no CSRF):

| Route | |
|---|---|
| `GET /_inspector` | The page (`ui/index.html`, with the base path written in), `app.js`, `app.css`: vanilla JS, no build; its own `Content-Security-Policy` (`'self'` only) |
| `GET /_inspector/api/entries?kind&tag&q&before&batch&limit` | `{ entries (summaries, no data), counts, paused }` |
| `GET /_inspector/api/entries/:id` | `{ entry, related (its batch and the jobs it dispatched), origin (the request that dispatched a job) }` |
| `GET /_inspector/api/entries/:id/mail` | The mail's HTML: `default-src 'none'` with inline styles, `X-Frame-Options: SAMEORIGIN`, shown in a sandboxed iframe |
| `DELETE /_inspector/api/entries` | Clear (needs `X-Cslug-Inspector: 1`) |
| `POST /_inspector/api/pause` `{ paused }` | Pause or resume every process (needs `X-Cslug-Inspector: 1`) |

The client builds every node with `textContent`: recorded data is never parsed as HTML outside the mail frame.

## Storage

`InspectorStore`: SQLite (`bun:sqlite`) at `inspector.file` (default `.cslug/inspector.sqlite`, git-ignored), WAL
with a busy timeout, so the web, worker and scheduler processes of `cslug dev` write to it together and entries
survive restarts. Never the app's database. Entries older than `inspector.keep` (default `24h`) and beyond
`inspector.maxEntries` (default 20 000) are pruned at boot and every hour. `paused` (shared by every process)
stops writing.

## Config (`config/inspector.ts`)

| Key | Default | |
|---|---|---|
| `enabled` | `true` | `false`: off in development too |
| `path` | `/_inspector` | Where the dashboard is served (also never recorded) |
| `file` | `.cslug/inspector.sqlite` | Relative to the app |
| `watch` | every kind | The kinds to record |
| `ignore.paths` | `[]` | Prefixes (`/assets`) or globs (`/api/*/ping`, `/files/**`) |
| `redact` | `[]` | More key fragments never stored |
| `keep` | `24h` | |
| `maxEntries` | `20000` | |
| `slowQueryMs` | `100` | Tags a query `slow` |
| `slowRequestMs` | `1000` | Tags a request `slow` |

## Commands

`cslug inspector:clear` deletes every entry; `cslug inspector:prune [--all]` applies `keep` and `maxEntries`.
Both refuse outside development.
