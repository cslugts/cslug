# Inspector (development only)

`@cslug/inspector` records what your app does while you develop it: every request with its payload and response,
the exceptions, the SQL queries with their parameters, log lines, events, jobs, scheduled runs, mail as it was
rendered, notifications, cache reads and writes, outgoing HTTP calls, rendered views and AI runs. Each entry knows
the request (or job) it belongs to, so you can see everything one request caused, including the jobs it
dispatched and what they did in the worker.

It runs **only with `APP_ENV=development`**. In `test`, `staging` and `production` it does nothing at all: nothing
is observed, no file is written, and no setting can turn it on.

## Setup

```bash
cslug add inspector     # bun add @cslug/inspector; InspectorProvider first in bootstrap/providers.ts;
                        # config/inspector.ts
cslug dev               # APP_ENV=development (the default in .env)
```

`cslug add` puts the provider at the top of the list, so it starts recording before the other providers boot:

```ts
// bootstrap/providers.ts
import { InspectorProvider } from '@cslug/inspector'
import { DatabaseProvider } from '@cslug/database'
import { HttpProvider } from '@cslug/http'

export const providers = [
  InspectorProvider,
  DatabaseProvider,
  HttpProvider,
  // …
]
```

It is a regular dependency, not a dev dependency: `bootstrap/providers.ts` imports it in every environment, and a
production install skips dev dependencies. Installed in production, it stays inert.

Entries go to `.cslug/inspector.sqlite` (git-ignored), never to your database. `cslug dev` runs the web server, the
workers and the scheduler as separate processes; they all write to that file, and entries survive the restarts
`cslug dev` does when a file changes.

## The dashboard

Open **`/_inspector`** while `cslug dev` runs (for example `http://localhost:3000/_inspector`).

- The sidebar lists the kinds with their counts; the list updates every 2 seconds while the tab is visible.
- Type in the filter box to search the summaries; click a tag (`slow`, `status:5xx`, `miss`…) to filter by it.
  "Older entries" loads the next page.
- Click an entry to open it. A request shows its headers, payload, response headers and body, then **what it did**:
  its log lines, queries, events, cache calls, outgoing HTTP calls, mail and the jobs it dispatched, in order, with
  their offset in milliseconds. A job links back to the request that dispatched it. "As a list" shows the whole
  batch.
- A query shows its SQL (with a copy button) and parameters; an exception its stack; a mail its recipients, a
  preview of the HTML (in a sandboxed frame: no scripts run) and the text part.
- "Copy as cURL" replays a request from a terminal (redacted headers are left out).
- **Pause** stops recording in every process (web, workers, scheduler) until you resume; **Clear** deletes every
  entry.

The page needs no build step and works in every preset, API-only apps included. It sends its own
`Content-Security-Policy` (its own files only), so your app's CSP does not apply to it. Clear and pause need an
`X-Cslug-Inspector: 1` header, which a page on another site cannot send without a CORS preflight.

Change the path with `path` in `config/inspector.ts`. Like everything else here, the dashboard exists only in
development: in any other environment `/_inspector` is a 404.

## What is recorded

| Kind | What | From |
|---|---|---|
| `request` | Method, path, route, status, duration, IP, headers, query, payload, response headers and body (text types, up to 64 KB) | `@cslug/http` |
| `exception` | Class, message, code, status, stack, the error handlers that matched | `@cslug/http` |
| `query` | SQL, parameters, duration, rows, inside a transaction or not, the error | `@cslug/database` |
| `log` | Every log line, `debug` included | core's `Logger` |
| `event` | Name, payload, listeners | core's `EventBus` |
| `job` | Dispatched (queue, payload, delay, after commit or not), then processed, retrying or failed (attempt, duration, error) | `@cslug/queue` |
| `schedule` | Each scheduled run and its status | `@cslug/queue` |
| `mail` | Recipients, subject, the HTML and text parts, attachments (name and size), queued or not | `@cslug/mail` |
| `notification` | Type, channel, recipient, message, then sent or failed | `@cslug/notification` |
| `cache` | get, set, has, forget, increment, flush, remember: the key, hit or miss, ttl (never the value) | core's `Cache` |
| `http_client` | Outgoing `fetch` calls: method, URL, status, duration | `fetch` |
| `view` | The page rendered by `view()` and its props | `@cslug/vue` |
| `ai` | Agent, model, steps, tokens, cost, the messages | `@cslug/ai` |

A job's entries belong to the job (`job:<id>`) and point back to the request that dispatched it, even when it ran
in the worker process. Entries are tagged for filtering: `status:2xx`…`status:5xx`, `slow` (queries over
`slowQueryMs`, requests over `slowRequestMs`), `failed`, `hit` / `miss`, a log level, a job status.

Not recorded: the dashboard's own requests (`/_inspector`, or your `path`), the live-reload stream, `/health/*`, static files, and
paths in `ignore.paths`, along with everything those requests did.

## Configuration

```ts
// config/inspector.ts
import { defineConfig } from '@cslug/core'

export default defineConfig({
  enabled: true, // false: off in development too
  path: '/_inspector', // where the dashboard is served
  keep: '24h', // older entries are deleted
  maxEntries: 20_000,
  watch: ['request', 'exception', 'query', 'log', 'job', 'mail'], // default: every kind
  ignore: { paths: ['/assets', '/api/*/ping'] }, // prefixes, or globs (* within a segment, ** across)
  redact: ['iban'], // more key fragments never stored
  slowQueryMs: 100,
  slowRequestMs: 1000,
})
```

Pruning runs when the app starts and every hour.

## Privacy

The inspector stores real data from your development database and requests. Before an entry is written, values
are replaced by `[redacted]` when their key contains `password`, `secret`, `token`, `authorization`, `cookie`,
`apikey`, `api_key`, `cardnumber` or `cvv` (the same list as the logger), or a fragment from `redact`; the
`Authorization`, `Cookie`, `Set-Cookie`, `X-CSRF-Token` and `X-API-Key` headers always are. SQL parameters and mail
bodies are stored as they are (a magic link in a mail stays readable, which is what you want while developing).

## Commands

```bash
cslug inspector:clear          # delete every entry
cslug inspector:prune          # apply keep and maxEntries now
cslug inspector:prune --all    # same as clear
```

Both refuse outside development.

## Reading entries in code

The store is bound while the inspector records, for a script or a test helper of your own:

```ts
import { currentApp } from '@cslug/core'
import { InspectorStore } from '@cslug/inspector'

const store = currentApp().resolve(InspectorStore)
const slow = store.list({ kind: 'query', tag: 'slow', limit: 20 })
const everything = store.related(slow[0]?.batchId ?? '') // the request and what it caused, oldest first
```

## How it works

Packages report what they do through core's `Instrumentation` (guide 23): nothing listens in production, where a
report is one boolean check. In development the inspector listens, redacts, and writes entries in batches every
250 ms, so a request never waits on the file.

## Reference

```ts
import { InspectorProvider, InspectorStore, Recorder, inspectorEnabled, openStore, pruneStore, redact,
  describeEntry, inspectorRoutes, IGNORED_PATHS, KINDS, MUTATION_HEADER, type Entry, type EntryQuery,
  type InspectorConfig } from '@cslug/inspector'
```

| | |
|---|---|
| `InspectorProvider` | Records in development; commands `inspector:clear`, `inspector:prune` |
| `inspectorEnabled(app)` | Whether it records: `APP_ENV=development` and `enabled` not false |
| `InspectorStore` | `list({ kind, tag, q, before, batch, limit })`, `get(id)`, `related(batchId)`, `counts()`, `clear()`, `prune()`, `paused` |
| `Recorder` | Turns `Instrumentation` reports, log lines, cache calls, `fetch` calls and views into entries |
| `redact(value, fragments?)` | The redacted, JSON-safe copy that entries store |
| `inspectorRoutes(router, store, path)` | The dashboard and its JSON API (registered by the provider) |

Package docs: [packages/inspector/docs](../packages/inspector/docs/README.md).
