# @cslug/inspector

A development-only dashboard: what the app did, request by request. Requests, exceptions, queries (with their
parameters), log lines, events, jobs, scheduled runs, mail (rendered), notifications, cache operations, outgoing
HTTP calls, rendered views and AI runs are recorded in `.cslug/inspector.sqlite`, each with the request or job it
belongs to, and shown at `/_inspector`. It runs only with `APP_ENV=development` and does nothing at all in any other environment.
`cslug add inspector` installs it, lists `InspectorProvider` first and writes `config/inspector.ts`.

Part of [cslug](https://github.com/cslugts/cslug). Docs: [docs/README.md](docs/README.md), [docs/api.md](docs/api.md),
[guide 27](../../guides/27-inspector.md).
