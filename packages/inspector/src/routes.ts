import { join } from 'node:path'
import { BadRequestError, NotFoundError, type ObservationKind } from '@cslug/core'
import { type HttpContext, json, type Router } from '@cslug/http'
import type { Entry, InspectorStore } from './store'

const UI = join(import.meta.dir, '../ui')

export const KINDS: readonly ObservationKind[] = [
  'request',
  'exception',
  'query',
  'log',
  'event',
  'job',
  'schedule',
  'mail',
  'notification',
  'cache',
  'http_client',
  'view',
  'ai',
  'realtime',
  'flag',
]

/** The dashboard's own policy: its files only (set on the response, so the app's CSP and frame rules do not apply). */
const PAGE_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
/** A rendered mail, framed by the dashboard: no scripts, inline styles (mail CSS is inlined), any image. */
const MAIL_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src * data:; font-src * data:; frame-ancestors 'self'"

/** Mutations need this header: a page on another site cannot send it without a CORS preflight, which is refused. */
export const MUTATION_HEADER = 'x-cslug-inspector'

const summary = (e: Entry) => {
  const { data: _data, ...rest } = e
  return rest
}

const file = (name: string, type: string) =>
  new Response(Bun.file(join(UI, name)), {
    headers: { 'content-type': type, 'cache-control': 'no-cache', 'content-security-policy': PAGE_CSP },
  })

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** The dashboard: its page and files, and a JSON API over the store, under `path` (default `/_inspector`). */
export function inspectorRoutes(router: Router, store: () => InspectorStore, path: string): void {
  const guard = (ctx: HttpContext) => {
    if (ctx.request.header(MUTATION_HEADER) !== '1')
      throw new BadRequestError('inspector.missing_header', `Send the ${MUTATION_HEADER}: 1 header`)
  }
  router.load(
    (r) => {
      r.get('/', async () => {
        const html = (await Bun.file(join(UI, 'index.html')).text()).replaceAll('{{base}}', escapeAttr(path))
        return new Response(html, {
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'content-security-policy': PAGE_CSP,
          },
        })
      }).name('index')
      r.get('/app.js', () => file('app.js', 'text/javascript; charset=utf-8')).name('script')
      r.get('/app.css', () => file('app.css', 'text/css; charset=utf-8')).name('style')

      r.get('/api/entries', (ctx) => {
        const kind = ctx.request.query('kind')
        if (kind && !KINDS.includes(kind as ObservationKind))
          throw new BadRequestError('inspector.unknown_kind', `Unknown kind "${kind}"`)
        const s = store()
        const entries = s.list({
          kind: (kind || undefined) as ObservationKind | undefined,
          tag: ctx.request.query('tag') || undefined,
          q: ctx.request.query('q') || undefined,
          before: ctx.request.query('before') || undefined,
          batch: ctx.request.query('batch') || undefined,
          limit: Number(ctx.request.query('limit')) || 50,
        })
        return json({ entries: entries.map(summary), counts: s.counts(), paused: s.paused })
      }).name('entries')

      r.get('/api/entries/:id', (ctx) => {
        const s = store()
        const entry = s.get(ctx.params.id as string)
        if (!entry) throw new NotFoundError('entry')
        const related = entry.batchId
          ? s
              .related(entry.batchId)
              .filter((e) => e.id !== entry.id)
              .map(summary)
          : []
        // a job's entries also show the request that dispatched it
        const origin = entry.originId ? s.list({ batch: entry.originId, kind: 'request', limit: 1 })[0] : undefined
        return json({ entry, related, origin: origin ? summary(origin) : null })
      }).name('entry')

      r.get('/api/entries/:id/mail', (ctx) => {
        const entry = store().get(ctx.params.id as string)
        if (entry?.kind !== 'mail') throw new NotFoundError('mail')
        const html =
          typeof entry.data.html === 'string'
            ? entry.data.html
            : `<pre>${String(entry.data.text ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')}</pre>`
        return new Response(html, {
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'content-security-policy': MAIL_CSP,
            'x-frame-options': 'SAMEORIGIN',
            'cache-control': 'no-store',
          },
        })
      }).name('mail')

      r.delete('/api/entries', (ctx) => {
        guard(ctx)
        return json({ deleted: store().clear() })
      }).name('clear')

      r.post('/api/pause', async (ctx) => {
        guard(ctx)
        const { paused } = await ctx.request.body()
        store().paused = paused === true || paused === 'true'
        return json({ paused: store().paused })
      }).name('pause')
    },
    { prefix: path, as: 'inspector' },
  )
}
