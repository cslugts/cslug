import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { Application, inject, Logger } from '@cslug/core'
import {
  boolean,
  Database,
  DatabaseProvider,
  id,
  integer,
  Repository,
  type Row,
  sql,
  table,
  text,
  timestamp,
} from '@cslug/database'
import { SQL } from 'bun'
import { defineComponent, h } from 'vue'
import { type TableOptions, tableQuery } from '../src/server'
import { render, testApp } from './support'

const ui = await import('../src')
const hasDb = !!process.env.DATABASE_URL

const customers = table('ui_customers', {
  id: id(),
  name: text(),
  email: text(),
  plan: text().oneOf(['free', 'pro']),
  seats: integer(),
  active: boolean(),
  createdAt: timestamp(),
})
@inject()
class CustomerRepository extends Repository(customers) {}

/** A query string, like `ctx.request`. */
const qs = (s: string) => {
  const params = new URLSearchParams(s)
  return { query: (k: string) => params.get(k) ?? undefined }
}

describe.skipIf(!hasDb)('tableQuery() against a repository (guide 32)', () => {
  let app: Application
  let admin: SQL
  const name = `cslug_ui_${process.pid}_${Math.random().toString(36).slice(2, 8)}`
  let repo: CustomerRepository
  beforeAll(async () => {
    const url = process.env.DATABASE_URL as string
    admin = new SQL(Object.assign(new URL(url), { pathname: '/postgres' }).toString(), { max: 1 })
    await admin.unsafe(`create database "${name}"`)
    app = new Application({
      root: import.meta.dir,
      configs: {
        app: { env: 'test' },
        database: { url: Object.assign(new URL(url), { pathname: `/${name}` }).toString() },
      },
    })
    app.useProviders([DatabaseProvider])
    app.singleton(Logger, () => Logger.null())
    await app.start()
    const db = app.resolve(Database)
    await db.exec(sql`create table ui_customers (id uuid primary key, name text not null, email text not null,
      plan text not null, seats integer not null, active boolean not null, created_at timestamptz not null)`)
    repo = app.resolve(CustomerRepository)
    const names = [
      'Ada Lovelace',
      'Grace Hopper',
      'Alan Turing',
      'Katherine Johnson',
      'Edsger Dijkstra',
      'Barbara Liskov',
      'Donald Knuth',
    ]
    for (const [i, n] of names.entries())
      await repo.create({
        name: n,
        email: `${n.split(' ')[0]?.toLowerCase()}@example.com`,
        plan: i % 2 ? 'pro' : 'free',
        seats: i + 1,
        active: i !== 3,
        createdAt: new Date(Date.UTC(2027, 0, i + 1)),
      })
  })
  afterAll(async () => {
    await app?.shutdown()
    await admin.unsafe(`drop database if exists "${name}" with (force)`)
    await admin.close()
  })

  const options: TableOptions<keyof Row<typeof customers> & string> = {
    search: ['name', 'email'],
    sortable: ['name', 'seats', 'createdAt'],
    defaultSort: '-createdAt',
    filters: { plan: ['free', 'pro'], active: true },
    perPage: 3,
  }

  test('pages, with the default sort and what the table offers', async () => {
    const t = await tableQuery(repo, qs(''), options)
    expect(t.rows.map((r) => r.name)).toEqual(['Donald Knuth', 'Barbara Liskov', 'Edsger Dijkstra'])
    expect(t.meta).toEqual({ page: 1, perPage: 3, total: 7, lastPage: 3 })
    expect(t.sort).toEqual({ key: 'createdAt', dir: 'desc' })
    expect(t.options).toEqual({
      sortable: ['name', 'seats', 'createdAt'],
      filters: { plan: ['free', 'pro'], active: null },
      searchable: true,
    })
    expect((await tableQuery(repo, qs('page=3'), options)).rows.map((r) => r.name)).toEqual(['Ada Lovelace'])
  })

  test('search (any column, case-insensitive, % taken literally), filters, sort; unknown values are ignored', async () => {
    const found = await tableQuery(repo, qs('q=LOVE&sort=name'), options)
    expect(found.rows.map((r) => r.name)).toEqual(['Ada Lovelace'])
    expect(found.search).toBe('LOVE')
    expect((await tableQuery(repo, qs('q=grace@'), options)).rows.map((r) => r.name)).toEqual(['Grace Hopper'])
    expect((await tableQuery(repo, qs('q=%'), options)).meta.total).toBe(0)
    const pro = await tableQuery(repo, qs('plan=pro&sort=-seats&perPage=10'), options)
    expect(pro.rows.map((r) => r.seats)).toEqual([6, 4, 2])
    expect(pro.filters).toEqual({ plan: 'pro' })
    const inactive = await tableQuery(repo, qs('active=false'), options)
    expect(inactive.rows.map((r) => r.name)).toEqual(['Katherine Johnson'])
    // a value outside the list, a column not sortable, a page size beyond the limit: ignored or capped
    const odd = await tableQuery(repo, qs('plan=gold&sort=email&perPage=5000'), { ...options, maxPerPage: 5 })
    expect([odd.meta.total, odd.sort, odd.meta.perPage]).toEqual([7, { key: 'createdAt', dir: 'desc' }, 5])
  })

  test('scope narrows the query first; an unknown column is a clear error', async () => {
    const big = await tableQuery(repo, qs(''), { ...options, scope: (q) => q.whereSql(sql`seats > 4`) })
    expect(big.meta.total).toBe(3)
    await expect(tableQuery(repo, qs(''), { search: ['nope' as never] })).rejects.toThrow(
      'ui_customers has no column "nope"',
    )
  })
})

describe('DataTable markup', () => {
  let app: Application
  beforeAll(async () => {
    app = await testApp()
  })
  afterAll(() => app.shutdown())

  const result = {
    rows: [
      { id: 'c1', name: 'Ada', plan: 'pro', seats: 1200, active: true, createdAt: '2027-01-02' },
      { id: 'c2', name: 'Grace', plan: 'free', seats: 3, active: false, createdAt: '2027-01-03' },
    ],
    meta: { page: 2, perPage: 2, total: 6, lastPage: 3 },
    sort: { key: 'name', dir: 'asc' as const },
    search: 'a',
    filters: { plan: 'pro' },
    options: { sortable: ['name'], filters: { plan: ['free', 'pro'] }, searchable: true },
  }
  const columns = [
    { key: 'name', sortable: true },
    { key: 'plan' },
    { key: 'seats', format: 'number' as const, align: 'end' as const },
    { key: 'active', format: 'boolean' as const },
    { key: 'createdAt', label: 'Since', format: 'date' as const },
  ]

  test('a GET toolbar keeping the sort, sortable headers as links, formatted cells, slots, the page links', async () => {
    const Page = defineComponent({
      setup: () => () =>
        h(
          ui.DataTable,
          { table: result, columns, url: '/customers?q=a&plan=pro&sort=name&page=2' },
          {
            'cell-plan': ({ row }: { row: { plan: string } }) => h('b', row.plan.toUpperCase()),
            'row-actions': ({ row }: { row: { id: string } }) => h('a', { href: `/customers/${row.id}` }, 'Open'),
          },
        ),
    })
    const { html, state } = await render(Page)
    expect(html).toContain(
      '<form class="cs-table__toolbar" method="get" action="/customers?q=a&amp;plan=pro&amp;sort=name&amp;page=2"><input type="hidden" name="sort" value="name">',
    )
    expect(html).toContain('<input class="cs-input" type="search" name="q" value="a" placeholder="Search…">')
    expect(html).toContain('<option value="pro" selected>pro</option>')
    expect(html).toContain(
      'aria-sort="ascending"><a class="cs-table__sort" href="/customers?q=a&amp;plan=pro&amp;sort=-name">Name',
    )
    expect(html).toContain('<th scope="col">Plan</th>')
    expect(html).toContain('<td class="cs-table__cell--end">1,200</td>')
    expect(html).toContain('<td><b>PRO</b></td>')
    expect(html).toContain('<td class="cs-table__actions"><a href="/customers/c1">Open</a></td>')
    expect(html).toMatch(/<td>✓<\/td><td>Jan 2, 2027<\/td>/)
    expect(html).toContain('<span class="cs-table__count">3–4 of 6</span>')
    expect(html).toContain('href="/customers?q=a&amp;plan=pro&amp;sort=name&amp;page=3"')
    expect(html).toContain('<a class="cs-table__reset" href="/customers?sort=name">Reset</a>')
    expect([...state.runtimes]).toEqual([])
  })

  test('selectable: checkboxes tied to the bulk form, select-all through the component script; empty state', async () => {
    const { html, state } = await render(
      ui.DataTable,
      { table: result, columns, selectable: true, url: '/c' },
      {
        bulk: ({ form }: { form: string }) =>
          h('button', { type: 'submit', form, formaction: '/c/archive' }, 'Archive'),
      },
    )
    const form = /<form id="(cs-table-[^"]+-bulk)" method="post" hidden><\/form>/.exec(html)?.[1] as string
    expect(html).toContain(`<button type="submit" form="${form}" formaction="/c/archive">Archive</button>`)
    expect(html).toContain(`<input type="checkbox" name="ids[]" value="c1" form="${form}" aria-label="Select">`)
    expect(html).toContain('data-cs-select-all')
    expect([...state.runtimes]).toEqual(['@cslug/vue-components'])
    const empty = await render(ui.DataTable, {
      table: { ...result, rows: [], meta: { page: 1, perPage: 2, total: 0, lastPage: 1 } },
      columns,
      url: '/c',
    })
    expect(empty.html).toContain('<td colspan="5" class="cs-table__empty">Nothing here.</td>')
    expect(empty.html).toContain('<span class="cs-table__count">0–0 of 0</span>')
  })

  test('formatCell: money as a Money or as minor units with the column currency', async () => {
    const Page = defineComponent({
      setup: () => () =>
        h('p', [
          ui.formatCell({ key: 'm', format: 'money' }, { m: { amount: 1250n, currency: 'EUR' } }),
          ' / ',
          ui.formatCell({ key: 'n', format: 'money', currency: 'USD' }, { n: 990 }),
        ]),
    })
    expect((await render(Page)).html).toBe('<p>€12.50 / $9.90</p>')
  })

  test('DescriptionList', async () => {
    const { html } = await render(ui.DescriptionList, {
      items: [{ label: 'Email', value: 'a@b.c' }, { label: 'Phone' }],
    })
    expect(html).toBe(
      '<dl class="cs-dl"><div class="cs-dl__row"><dt>Email</dt><dd>a@b.c</dd></div><div class="cs-dl__row"><dt>Phone</dt><dd>—</dd></div></dl>',
    )
  })
})
