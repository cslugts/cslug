# @cslug/inspector: API

```ts
import { InspectorProvider, InspectorStore, Recorder, inspectorEnabled, openStore, pruneStore, redact,
  describeEntry, inspectorRoutes, IGNORED_PATHS, KINDS, MUTATION_HEADER, type Entry, type EntryQuery, type InspectorConfig } from '@cslug/inspector'
```

| | |
|---|---|
| `InspectorProvider` | Records in development (see docs/README.md); `inspector:clear`, `inspector:prune` |
| `inspectorEnabled(app)` | `app.env === 'development'` and `inspector.enabled !== false` |
| `InspectorStore(file)` | `insert(entries)`, `list({ kind, before, tag, q, batch, limit })` (newest first, 50 by default, at most 500), `get(id)`, `related(batchId)` (the batch and the jobs it dispatched, oldest first), `counts()`, `clear()`, `prune(olderThan, max)`, `paused` (get/set), `close()`. Bound in the container while recording |
| `openStore(app)`, `pruneStore(app, store, now?)` | The store at `inspector.file`; prune with `inspector.keep` / `maxEntries` |
| `Recorder(app, store, options)` | `start()`, `flush()`, `stop()`; options `watch`, `ignorePaths`, `redact`, `slowQueryMs`, `slowRequestMs` |
| `Entry` | `{ id, kind, batchId?, originId?, traceId?, userId?, role?, createdAt, summary, tags, data }`; ids are UUIDv7 (they sort by time) |
| `redact(value, fragments?)` | The JSON-safe, redacted copy entries store |
| `describeEntry(kind, data, options)` | `{ summary, tags }` for lists and filters (`status:2xx`, `slow`, `failed`, `hit`, `miss`, a log level, a job status) |
| `IGNORED_PATHS` | Paths never recorded |
| `inspectorRoutes(router, store, path)` | The dashboard and its API (docs/README.md) |
| `KINDS` | Every kind, in the sidebar's order |
| `MUTATION_HEADER` | `x-cslug-inspector`: required (`1`) on clear and pause |
