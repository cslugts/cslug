import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ObservationKind } from '@cslug/core'

/** One recorded entry: what happened, the unit of work it belongs to, a line for lists, and its (redacted) data. */
export type Entry = {
  id: string
  kind: ObservationKind
  /** The request, `job:<id>` or `schedule:<name>` it belongs to. */
  batchId?: string
  /** For a job's entries: the request that dispatched it. */
  originId?: string
  traceId?: string
  userId?: string
  role?: string
  /** Epoch ms. */
  createdAt: number
  summary: string
  tags: string[]
  data: Record<string, unknown>
}

export type EntryQuery = {
  kind?: ObservationKind
  /** Entries older than this id (ids sort by time). */
  before?: string
  tag?: string
  /** Text in the summary. */
  q?: string
  batch?: string
  limit?: number
}

type Row = {
  id: string
  kind: string
  batch_id: string | null
  origin_id: string | null
  trace_id: string | null
  user_id: string | null
  role: string | null
  created_at: number
  summary: string
  tags: string
  data: string
}

const toEntry = (r: Row): Entry => ({
  id: r.id,
  kind: r.kind as ObservationKind,
  ...(r.batch_id ? { batchId: r.batch_id } : {}),
  ...(r.origin_id ? { originId: r.origin_id } : {}),
  ...(r.trace_id ? { traceId: r.trace_id } : {}),
  ...(r.user_id ? { userId: r.user_id } : {}),
  ...(r.role ? { role: r.role } : {}),
  createdAt: r.created_at,
  summary: r.summary,
  tags: JSON.parse(r.tags) as string[],
  data: JSON.parse(r.data) as Record<string, unknown>,
})

/**
 * The entries, in a SQLite file (`.cslug/inspector.sqlite`) that the web, worker and scheduler processes of
 * `cslug dev` share (WAL, with a busy timeout) and that survives their restarts. Never the app's database.
 */
export class InspectorStore {
  readonly db: Database

  constructor(readonly file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new Database(file, { create: true })
    this.db.exec('pragma journal_mode = wal')
    this.db.exec('pragma busy_timeout = 5000')
    this.db.exec('pragma synchronous = normal')
    this.db.exec(`create table if not exists entries (
      id text primary key,
      kind text not null,
      batch_id text,
      origin_id text,
      trace_id text,
      user_id text,
      role text,
      created_at integer not null,
      summary text not null,
      tags text not null,
      data text not null
    )`)
    this.db.exec('create index if not exists entries_kind on entries (kind, id)')
    this.db.exec('create index if not exists entries_batch on entries (batch_id)')
    this.db.exec('create index if not exists entries_origin on entries (origin_id)')
    this.db.exec('create table if not exists meta (key text primary key, value text not null)')
  }

  insert(entries: readonly Entry[]): void {
    if (!entries.length) return
    const statement = this.db.prepare(
      `insert or ignore into entries (id, kind, batch_id, origin_id, trace_id, user_id, role, created_at, summary, tags, data)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    this.db.transaction(() => {
      for (const e of entries)
        statement.run(
          e.id,
          e.kind,
          e.batchId ?? null,
          e.originId ?? null,
          e.traceId ?? null,
          e.userId ?? null,
          e.role ?? null,
          e.createdAt,
          e.summary,
          JSON.stringify(e.tags),
          JSON.stringify(e.data),
        )
    })()
  }

  /** Newest first. */
  list(query: EntryQuery = {}): Entry[] {
    const where: string[] = []
    const params: (string | number)[] = []
    if (query.kind) where.push('kind = ?') && params.push(query.kind)
    if (query.before) where.push('id < ?') && params.push(query.before)
    if (query.batch) where.push('(batch_id = ? or origin_id = ?)') && params.push(query.batch, query.batch)
    if (query.tag) where.push('exists (select 1 from json_each(tags) where value = ?)') && params.push(query.tag)
    if (query.q) where.push("summary like ? escape '\\'") && params.push(`%${query.q.replace(/[\\%_]/g, '\\$&')}%`)
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 500)
    const rows = this.db
      .query<Row, (string | number)[]>(
        `select * from entries ${where.length ? `where ${where.join(' and ')}` : ''} order by id desc limit ${limit}`,
      )
      .all(...params)
    return rows.map(toEntry)
  }

  get(id: string): Entry | undefined {
    const row = this.db.query<Row, [string]>('select * from entries where id = ?').get(id)
    return row ? toEntry(row) : undefined
  }

  /** Everything one unit of work did, and the jobs it dispatched did, oldest first. */
  related(batchId: string): Entry[] {
    return this.db
      .query<Row, [string, string]>('select * from entries where batch_id = ? or origin_id = ? order by id')
      .all(batchId, batchId)
      .map(toEntry)
  }

  counts(): Partial<Record<ObservationKind, number>> {
    const rows = this.db
      .query<{ kind: string; n: number }, []>('select kind, count(*) as n from entries group by kind')
      .all()
    return Object.fromEntries(rows.map((r) => [r.kind, r.n]))
  }

  clear(): number {
    return this.db.run('delete from entries').changes
  }

  /** Remove entries older than `olderThan` (epoch ms) and all but the newest `max`; returns how many went. */
  prune(olderThan: number, max: number): number {
    let removed = this.db.run('delete from entries where created_at < ?', [olderThan]).changes
    removed += this.db.run('delete from entries where id not in (select id from entries order by id desc limit ?)', [
      max,
    ]).changes
    return removed
  }

  get paused(): boolean {
    return this.db.query<{ value: string }, []>("select value from meta where key = 'paused'").get()?.value === '1'
  }

  set paused(value: boolean) {
    this.db.run(
      "insert into meta (key, value) values ('paused', ?) on conflict (key) do update set value = excluded.value",
      [value ? '1' : '0'],
    )
  }

  close(): void {
    this.db.close()
  }
}
