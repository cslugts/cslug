// The inspector's client: no build step, no framework. Every node is built with textContent: recorded data
// (request bodies, mail, log lines) is never parsed as HTML here; a mail's HTML only renders in a sandboxed iframe.

const base = document.body.dataset.base ?? '/_inspector'
const api = (path) => `${base}/api${path}`
const MUTATION = { 'x-cslug-inspector': '1', 'content-type': 'application/json' }

const KINDS = [
  ['request', 'Requests'],
  ['exception', 'Exceptions'],
  ['query', 'Queries'],
  ['log', 'Logs'],
  ['event', 'Events'],
  ['job', 'Jobs'],
  ['schedule', 'Schedule'],
  ['mail', 'Mail'],
  ['notification', 'Notifications'],
  ['cache', 'Cache'],
  ['http_client', 'HTTP client'],
  ['view', 'Views'],
  ['ai', 'AI'],
  ['realtime', 'Realtime'],
  ['flag', 'Flags'],
]
const LABEL = Object.fromEntries(KINDS)

const state = { q: '', tag: '', paused: false, entries: [], route: null, timer: 0, renderedFor: '' }

// ── DOM helpers ──────────────────────────────────────────────────────────────────────────────────────────
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') node.className = v
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else node.setAttribute(k, v === true ? '' : String(v))
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue
    node.append(child instanceof Node ? child : document.createTextNode(String(child)))
  }
  return node
}
const $ = (id) => document.getElementById(id)
const time = (ms) =>
  new Date(ms).toLocaleTimeString(undefined, { hour12: false }) + `.${String(ms % 1000).padStart(3, '0')}`
const pretty = (v) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2))
const isEmpty = (v) =>
  v === undefined || v === null || v === '' || (typeof v === 'object' && Object.keys(v).length === 0)

function tagClass(tag) {
  if (tag === 'failed' || tag === 'status:5xx' || tag === 'error' || tag === 'miss') return 'badge bad'
  if (tag === 'slow' || tag === 'status:4xx' || tag === 'warn' || tag === 'retrying') return 'badge warn'
  if (tag === 'status:2xx' || tag === 'hit' || tag === 'processed' || tag === 'sent' || tag === 'completed')
    return 'badge ok'
  return 'badge'
}

async function getJson(url, init) {
  const res = await fetch(url, init)
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  return res.json()
}

// ── routing ──────────────────────────────────────────────────────────────────────────────────────────────
function parseRoute() {
  const [, view, arg] = /^#\/(k|e|b)\/(.+)$/.exec(location.hash) ?? []
  if (view === 'e') return { view: 'entry', id: decodeURIComponent(arg) }
  if (view === 'b') return { view: 'batch', batch: decodeURIComponent(arg) }
  if (view === 'k') return { view: 'list', kind: decodeURIComponent(arg) }
  return { view: 'list', kind: '' }
}

async function navigate() {
  state.route = parseRoute()
  state.entries = []
  state.renderedFor = ''
  if (state.route.view === 'entry') {
    getJson(api('/entries?limit=1'))
      .then((d) => {
        renderKinds(d.counts)
        setPaused(d.paused)
      })
      .catch(() => {})
    await showEntry(state.route.id)
  } else await refresh(true)
}

// ── lists ────────────────────────────────────────────────────────────────────────────────────────────────
function listUrl(before) {
  const r = state.route
  const params = new URLSearchParams()
  if (r.view === 'list' && r.kind) params.set('kind', r.kind)
  if (r.view === 'batch') {
    params.set('batch', r.batch)
    params.set('limit', '500')
  }
  if (state.q) params.set('q', state.q)
  if (state.tag) params.set('tag', state.tag)
  if (before) params.set('before', before)
  return api(`/entries?${params}`)
}

async function refresh(replace = false) {
  if (!state.route || state.route.view === 'entry') return
  let data
  try {
    data = await getJson(listUrl())
  } catch (error) {
    renderError(error)
    return
  }
  renderKinds(data.counts)
  setPaused(data.paused)
  if (replace || !state.entries.length) state.entries = data.entries
  else {
    // keep what was loaded with "Older"; put new ones on top
    const known = new Set(state.entries.map((e) => e.id))
    state.entries = [...data.entries.filter((e) => !known.has(e.id)), ...state.entries]
  }
  renderList()
}

async function loadOlder() {
  const last = state.entries.at(-1)
  if (!last) return
  const data = await getJson(listUrl(last.id))
  state.entries.push(...data.entries)
  renderList(data.entries.length === 0)
}

function renderKinds(counts = {}) {
  const current = state.route?.view === 'list' ? state.route.kind : null
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  const link = (kind, label, n) =>
    el(
      'a',
      { href: kind ? `#/k/${kind}` : '#/', class: current === kind ? 'current' : undefined },
      el('span', {}, label),
      el('span', { class: 'count' }, n ?? 0),
    )
  $('kinds').replaceChildren(link('', 'All', total), ...KINDS.map(([k, label]) => link(k, label, counts[k])))
}

function renderList(exhausted = false) {
  const r = state.route
  const main = $('main')
  const title =
    r.view === 'batch'
      ? el(
          'div',
          { class: 'detail' },
          el('a', { class: 'back', href: '#/' }, '← All entries'),
          el('h1', {}, `Batch ${r.batch}`),
        )
      : null
  const filter = state.tag
    ? el(
        'div',
        { class: 'tags-filter' },
        'Tag: ',
        el('button', { class: 'tag on', type: 'button', onclick: () => setTag('') }, `${state.tag} ✕`),
      )
    : null
  if (!state.entries.length) {
    main.replaceChildren(
      ...[title, filter].filter(Boolean),
      el(
        'p',
        { class: 'empty' },
        state.q || state.tag ? 'Nothing matches.' : 'Nothing recorded yet. Use the app; entries appear here.',
      ),
    )
    return
  }
  const rows = state.entries.map((e) =>
    el(
      'tr',
      { onclick: () => (location.hash = `#/e/${e.id}`) },
      el('td', { class: 'time' }, time(e.createdAt)),
      el('td', { class: 'kind' }, el('span', { class: 'badge kind' }, LABEL[e.kind] ?? e.kind)),
      el(
        'td',
        { class: 'summary' },
        e.summary,
        el(
          'span',
          { class: 'tags' },
          e.tags.map((t) =>
            el(
              'button',
              {
                type: 'button',
                class: `tag ${tagClass(t)}`,
                title: 'Filter by this tag',
                onclick: (event) => {
                  event.stopPropagation()
                  setTag(t)
                },
              },
              t,
            ),
          ),
        ),
      ),
      el('td', { class: 'role' }, e.role ?? ''),
    ),
  )
  const more =
    r.view === 'batch' || exhausted || state.entries.length < 50
      ? null
      : el('button', { class: 'more', type: 'button', onclick: loadOlder }, 'Older entries')
  // replaceChildren would print a null as text
  main.replaceChildren(
    ...[title, filter, el('table', { class: 'entries' }, el('tbody', {}, rows)), more].filter(Boolean),
  )
}

function renderError(error) {
  $('main').replaceChildren(el('p', { class: 'empty' }, `Could not load: ${error.message}`))
}

// ── one entry ────────────────────────────────────────────────────────────────────────────────────────────
function card(title, body, action) {
  return el(
    'section',
    { class: 'card' },
    el('h2', {}, el('span', {}, title), action ?? null),
    el('div', { class: 'body' }, body),
  )
}
const code = (v) => el('pre', {}, pretty(v))
function kv(object) {
  const rows = Object.entries(object ?? {})
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) =>
      el('tr', {}, el('td', {}, k), el('td', {}, typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v))),
    )
  return rows.length ? el('table', { class: 'kv' }, el('tbody', {}, rows)) : el('span', { class: 'badge' }, 'none')
}
function body(text) {
  if (typeof text !== 'string') return code(text)
  try {
    return code(JSON.parse(text))
  } catch {
    return code(text)
  }
}
function copyButton(label, text) {
  const button = el('button', { type: 'button' }, label)
  button.addEventListener('click', async () => {
    await navigator.clipboard.writeText(text)
    button.textContent = 'Copied'
    setTimeout(() => (button.textContent = label), 1200)
  })
  return button
}
const shellQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`
function curl(d) {
  const parts = ['curl', '-X', d.method, shellQuote(d.url)]
  for (const [k, v] of Object.entries(d.headers ?? {})) {
    if (['host', 'content-length', 'connection'].includes(k) || v === '[redacted]') continue
    parts.push('-H', shellQuote(`${k}: ${v}`))
  }
  if (d.payload !== undefined && d.method !== 'GET') parts.push('--data', shellQuote(JSON.stringify(d.payload)))
  return parts.join(' ')
}

function sections(entry) {
  const d = entry.data
  switch (entry.kind) {
    case 'request':
      return [
        card(
          'Request',
          kv({
            method: d.method,
            url: d.url,
            route: d.route,
            pattern: d.routePath,
            status: d.status,
            duration: `${d.ms} ms`,
            ip: d.ip,
          }),
          copyButton('Copy as cURL', curl(d)),
        ),
        card('Headers', kv(d.headers)),
        isEmpty(d.query) ? null : card('Query', code(d.query)),
        d.payload === undefined ? null : card('Payload', code(d.payload)),
        card('Response headers', kv(d.responseHeaders)),
        d.response === undefined ? null : card('Response body', body(d.response)),
      ]
    case 'exception':
      return [
        card(
          'Exception',
          kv({
            class: d.class,
            message: d.message,
            code: d.code,
            status: d.status,
            handlers: d.handlers?.join(', '),
            path: d.path && `${d.method} ${d.path}`,
          }),
        ),
        d.cause ? card('Cause', kv(d.cause)) : null,
        d.stack ? card('Stack', code(d.stack)) : null,
      ]
    case 'query':
      return [
        card('SQL', code(d.sql), copyButton('Copy', d.sql)),
        card('Parameters', code(d.params ?? [])),
        card('Details', kv({ duration: `${d.ms} ms`, rows: d.rows, transaction: d.transaction, error: d.error })),
      ]
    case 'mail': {
      const frame = el('iframe', {
        class: 'mail',
        sandbox: '',
        title: 'Mail preview',
        src: api(`/entries/${entry.id}/mail`),
        referrerpolicy: 'no-referrer',
      })
      return [
        card(
          'Mail',
          kv({
            mailable: d.mailable,
            subject: d.subject,
            from: addr(d.from),
            to: addr(d.to),
            cc: addr(d.cc),
            bcc: addr(d.bcc),
            replyTo: addr(d.replyTo),
            locale: d.locale,
            queued: d.queued,
            transport: d.transport,
          }),
        ),
        card('Preview', frame),
        d.text ? card('Text part', code(d.text)) : null,
        isEmpty(d.attachments) ? null : card('Attachments', code(d.attachments)),
      ]
    }
    case 'log': {
      const { level, msg, ...fields } = d
      return [card(`[${level}] ${msg}`, isEmpty(fields) ? el('span', { class: 'badge' }, 'no fields') : code(fields))]
    }
    case 'job': {
      const { payload, stack, ...rest } = d
      return [card('Job', kv(rest)), card('Payload', code(payload)), stack ? card('Stack', code(stack)) : null]
    }
    case 'ai': {
      const { messages, ...rest } = d
      return [card('Run', kv(rest)), messages ? card('Messages', code(messages)) : null]
    }
    default:
      return [card('Data', code(d))]
  }
}
function addr(list) {
  if (!list) return undefined
  const one = (a) => (typeof a === 'string' ? a : a.name ? `${a.name} <${a.address}>` : a.address)
  const all = Array.isArray(list) ? list.map(one) : [one(list)]
  return all.length ? all.join(', ') : undefined
}

function timeline(entry, related, origin) {
  if (!related.length && !origin) return null
  const items = [...(origin ? [origin] : []), ...related]
  const start = Math.min(entry.createdAt, ...items.map((e) => e.createdAt))
  const li = (e) =>
    el(
      'li',
      { onclick: () => (location.hash = `#/e/${e.id}`) },
      el('span', { class: 'offset' }, `+${e.createdAt - start} ms`),
      el('span', {}, el('span', { class: 'badge kind' }, LABEL[e.kind] ?? e.kind)),
      el('span', { class: 'summary' }, e.summary),
    )
  const title = entry.kind === 'request' ? 'What this request did' : 'In the same batch'
  return [
    origin ? card('Dispatched by', el('ul', { class: 'timeline' }, li(origin))) : null,
    related.length
      ? card(
          `${title} (${related.length})`,
          el('ul', { class: 'timeline' }, related.map(li)),
          el('a', { href: `#/b/${encodeURIComponent(entry.batchId)}` }, 'As a list'),
        )
      : null,
  ]
}

async function showEntry(id) {
  let data
  try {
    data = await getJson(api(`/entries/${encodeURIComponent(id)}`))
  } catch (error) {
    renderError(error)
    return
  }
  const { entry, related, origin } = data
  const meta = el(
    'div',
    { class: 'meta' },
    el('span', {}, 'At ', el('b', {}, `${new Date(entry.createdAt).toLocaleDateString()} ${time(entry.createdAt)}`)),
    entry.role ? el('span', {}, 'Process ', el('b', {}, entry.role)) : null,
    entry.batchId
      ? el('span', {}, 'Batch ', el('a', { href: `#/b/${encodeURIComponent(entry.batchId)}` }, entry.batchId))
      : null,
    entry.userId ? el('span', {}, 'User ', el('b', {}, entry.userId)) : null,
    entry.traceId ? el('span', {}, 'Trace ', el('b', {}, entry.traceId)) : null,
    entry.tags.length
      ? el(
          'span',
          {},
          entry.tags.map((t) => el('span', { class: tagClass(t) }, t)),
        )
      : null,
  )
  $('main').replaceChildren(
    el(
      'div',
      { class: 'detail' },
      el('a', { class: 'back', href: `#/k/${entry.kind}` }, `← ${LABEL[entry.kind] ?? entry.kind}`),
      el('h1', {}, el('span', { class: 'badge kind' }, LABEL[entry.kind] ?? entry.kind), ' ', entry.summary),
      meta,
      ...sections(entry).filter(Boolean),
      ...(timeline(entry, related, origin) ?? []).filter(Boolean),
    ),
  )
  $('main').focus()
  window.scrollTo(0, 0)
}

// ── toolbar ──────────────────────────────────────────────────────────────────────────────────────────────
function setTag(tag) {
  state.tag = tag
  refresh(true)
}
function setPaused(paused) {
  state.paused = paused
  $('pause').textContent = paused ? 'Resume' : 'Pause'
  $('pause').classList.toggle('on', paused)
  $('live').textContent = paused ? 'paused' : 'live'
  $('live').classList.toggle('paused', paused)
}

$('pause').addEventListener('click', async () => {
  const data = await getJson(api('/pause'), {
    method: 'POST',
    headers: MUTATION,
    body: JSON.stringify({ paused: !state.paused }),
  })
  setPaused(data.paused)
})
$('clear').addEventListener('click', async () => {
  if (!confirm('Delete every recorded entry?')) return
  await getJson(api('/entries'), { method: 'DELETE', headers: MUTATION })
  if (state.route?.view !== 'list') location.hash = '#/'
  refresh(true)
})
let typing = 0
$('search').addEventListener('input', (event) => {
  clearTimeout(typing)
  typing = setTimeout(() => {
    state.q = event.target.value.trim()
    if (state.route?.view === 'entry') location.hash = '#/'
    else refresh(true)
  }, 200)
})

// poll while the tab is visible, on lists only (an open entry does not change)
function poll() {
  clearInterval(state.timer)
  state.timer = setInterval(() => {
    if (document.visibilityState === 'visible' && state.route?.view !== 'entry') refresh()
  }, 2000)
}
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh())
window.addEventListener('hashchange', navigate)
navigate()
poll()
