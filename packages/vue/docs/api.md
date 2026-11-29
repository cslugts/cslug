# @cslug/vue: API

| | |
|---|---|
| `view(Page, props, { status?, headers? })` | A `Responsable`: renders the page in the request |
| `renderPage(Page, props, { http?, static? })` | `{ html, state }` (`state.islands`, `state.modules`) |
| `onView((page, props, ctx) => …)` | Be told of every page `view()` renders (the test kit's `assertView`); returns an unsubscribe function |
| `renderStandalone(Page, props)` | One self-contained HTML file: no scripts, CSS and `public/` images inlined, islands as plain HTML |
| `<Assets entry="client" />` | In the layout `<head>` |
| `hydrate="load \| idle \| visible \| media:(…) \| none"` | On any component use; `idle` waits at most 2 s; `:ssr="false"` + `<template #fallback>` to skip server rendering |
| `serialize(value)` / `Serialized<T>` | What an island receives (bigint → string, Date → ISO); type island props per prop: `defineProps<{ day: Serialized<Day> }>()` |
| `useRequest()` | `locale`, `user`, `csrfToken`, `errors` (first message per field), `old`, `flash`, `url`, `alternates`, `nonce` (the CSP nonce, or `''`), `shared` |
| `sharePageData(key, (ctx) => value)` | Data for every page, computed once per render (returns an unregister function); `ctx` is undefined outside a request |
| `sharedData(key)` | A shared value, in server components and islands (`pageData().shared`, sent only with islands) |
| `useT()` | `t`, `tr`, `locale`, `formatMoney`, `formatDate` in the current locale |
| `route(name, params?, options?)` | |
| `formatDuration(minutes)`, `formatMoney`, `formatDate` | |
| `useForm(initial, options?)` | `data`, `errors`, `hasErrors`, `error`, `processing`, `progress`, `isDirty`, `wasSuccessful`, `recentlySuccessful`, `response`; `submit(event \| method, url?, options?)`, `get/post/put/patch/delete(url, options?)` → boolean, `cancel`, `transform`, `setError`, `clearErrors(...fields)`, `reset(...fields)`, `defaults(field?, value?)`. Callbacks (`FormCallbacks`): `onBefore`, `onStart`, `onProgress`, `onSuccess(response, { redirect })`, `onError(errors, { status, message })`, `onCancel`, `onFinish`; per call also `followRedirects`, `headers` (`SubmitOptions`). Live validation (`FormOptions`): `schema` (a `v` schema: browser checks), `validate` (`'client' \| 'server' \| 'both'`), `action`/`method`, `validationTimeout`; `validate(fields?, event? | { onSuccess, onValidationError })`, `touch`, `touched`, `valid`, `invalid`, `validating`, `isValidating(field)`, `validateFiles()`, `setValidationTimeout(ms)`; `submit()` with `options.action`. Built on `createForm()` (`@cslug/validation/form`): a newer server check aborts an older one, a submit cancels pending checks |
| `http` | `get(url, query?, options?)`, `post/put/patch/delete(url, data?, options?)` → `HttpResult` (`{ ok, status, data, errors, error, redirect?, cancelled? }`); JSON or multipart, CSRF, `X-Cslug-Request`; `RequestOptions` `{ headers, onProgress, signal }` |
| `csrfHeaders()` | For hand-written `fetch` |
| `defineStore(name, init, { persist? })` | State shared by the page's islands (fresh per call on the server) |
| `mountIslands({ setup? })` | Browser: hydrate the page's islands (`resources/client.ts`) |
| `buildAssets({ root, entries?, dev?, tailwind? })` | Also at `@cslug/vue/build` with `findIslands` and `aliasPlugin` |
| `cslug build [--dev]`, `cslug typecheck` | Commands (vue-tsc must be installed for `typecheck`) |
| `config('vue.routes')` | Name prefixes of the routes sent to the browser (default: all named routes) |
| `errorPages(root)` | The error views (`resources/views/errors/<status>.vue`, `4xx.vue`, `5xx.vue`) as `ExceptionHandler.pages`; `VueProvider` sets it. The view gets the declared props among `status`, `code`, `title`, `requestId`, `errors`, `params`, `detail`, `stack` (the last two for 5xx outside production) |
| `VueProvider` | Registers the `.vue` loader and the commands; under `cslug dev` (CSLUG_DEV=1, never in production): asset watcher, `/__cslug/live`, HMR unless CSLUG_HMR=0 |
| `registerVueLoader(root)` | What the provider and `@cslug/vue/register` call |
| `compileSfc(file, { root, ssr })`, `rewriteIslands(source, file)` | Used by the loader and the build |

Errors: slot content on an island (other than `#fallback`), an unknown `hydrate` value, a bound `:hydrate`,
`<style lang>` other than css/scss, and SCSS without the `sass` package are compile errors naming the file.
Props that would not survive JSON (functions, class instances, cycles) are logged in development.

## Pages from files

`r.pages(dir)` in a routes file (guide 05). `VueProvider` sets `Router.pageResolver` to `pageRoutes(root, set)`:
`scanPages(dir)` reads `resources/views/<dir>` (`index.vue`, `[param]`, `[...catchAll]` → `*catchAll`, `(group)` folders
left out of the URL, `_` names skipped) and each page becomes a GET route whose action imports the file on first
request, runs its optional `load(ctx: PageContext)` export (props, a `Response`/`Responsable` returned as it is, or
nothing), and renders it with the route params and `load()`'s data, filtered to the props the page declares.

| | |
|---|---|
| `PageContext<'slug'>`, `PageLoader` | The type of `load(ctx)`: the `HttpContext` with typed `params` |
| `scanPages(dir)` | `{ file, path, name }[]` |
| `pageRoutes(root, set)` | The `RouteDef`s of a page set |

Under `cslug dev`, a page file added, deleted or moved (or a folder of them) re-compiles the routes (`HttpKernel.compile()`, which expands the page sets again): no restart.
