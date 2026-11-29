import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { Audit } from '@cslug/security'
import { adminApp, ExportProductsJob } from './support'

const hasDb = !!process.env.DATABASE_URL

describe.skipIf(!hasDb)('filters, saved views, actions, search (guide 33)', () => {
  let h: Awaited<ReturnType<typeof adminApp>>
  const ids: Record<string, string> = {}
  beforeAll(async () => {
    h = await adminApp()
    for (const [i, name] of ['Hammer', 'Saw', 'Tolkien', 'Dune'].entries()) {
      const row = (await h.repo().create({
        name,
        sku: `SKU-${i}`,
        price: BigInt(1000 * (i + 1)),
        active: i !== 1,
        category: i >= 2 ? 'books' : 'tools',
      } as never)) as unknown as { id: string }
      ids[name] = row.id
    }
  })
  afterAll(() => h?.drop())
  const page = async (path: string, init?: Parameters<typeof h.call>[1]) =>
    (await (await h.call(path, init)).text()).replace(/<!--\[-->|<!--\]-->|<!--v-if-->|<!---->/g, '')
  const count = (html: string) => /(\d+) in all/.exec(html)?.[1]

  test('filters: the controls in the GET form; select (options from the field), boolean, date range, custom', async () => {
    const all = await page('/admin/products')
    expect(all).toContain(
      '<select class="cs-select cs-admin__filter" name="category"><option value="">Category: all</option><option value="tools">Tools</option>',
    )
    expect(all).toContain('name="createdAt_from"')
    expect(count(all)).toBe('4')
    expect(count(await page('/admin/products?category=books'))).toBe('2')
    expect(count(await page('/admin/products?active=false'))).toBe('1')
    expect(count(await page('/admin/products?pricey=1'))).toBe('3')
    expect(count(await page('/admin/products?category=toys'))).toBe('4') // not an option: ignored
    const today = new Date().toISOString().slice(0, 10)
    expect(count(await page(`/admin/products?createdAt_from=${today}&createdAt_to=${today}`))).toBe('4')
    expect(count(await page('/admin/products?createdAt_to=2000-01-01'))).toBe('0')
    const filtered = await page('/admin/products?category=books')
    expect(filtered).toContain('<option value="books" selected>Books</option>')
    expect(filtered).toContain('class="cs-table__reset" href="/admin/products"')
  })

  test('saved views: tabs, the active one marked', async () => {
    const html = await page('/admin/products?active=false')
    expect(html).toMatch(
      /<a href="\/admin\/products\?active=false" class="cs-button cs-button--secondary cs-button--sm" aria-current="page">Inactive<\/a>/,
    )
  })

  test('bulk actions: checkboxes, a plain action posts at once, one with fields opens a dialog', async () => {
    const html = await page('/admin/products')
    expect(html).toContain('data-cs-select-all')
    expect(html).toMatch(
      /<button type="submit" class="cs-button cs-button--outline cs-button--sm" form="cs-table-[^"]+-bulk" formaction="\/admin\/products\/actions\/activate">Activate<\/button>/,
    )
    expect(html).toContain('<p id=')
    expect(html).toContain('Lower the price?')
    expect(html).toMatch(/<input class="cs-input" type="number" name="percent" form="cs-table-[^"]+-bulk" required>/)
  })

  test('running an action: on the selected records, a toast, back to the list', async () => {
    const res = await h.call('/admin/products/actions/activate', {
      method: 'POST',
      headers: { referer: 'https://example.test/admin/products?active=false' },
      form: { 'ids[]': ids.Saw as string },
    })
    expect([res.status, res.headers.get('location')]).toEqual([303, 'https://example.test/admin/products?active=false'])
    expect(await h.repo().find(ids.Saw)).toMatchObject({ active: true })
    expect(await page('/admin/products')).toContain('Activated 1.')
  })

  test('an action with fields: validated, then given to handle()', async () => {
    const bad = await h.call('/admin/products/actions/discount', {
      method: 'POST',
      form: { 'ids[]': ids.Dune as string, percent: '0' },
    })
    expect(bad.status).toBe(303)
    expect(await h.repo().find(ids.Dune)).toMatchObject({ price: 4000n })
    const body = new URLSearchParams([
      ['ids[]', ids.Dune as string],
      ['ids[]', ids.Tolkien as string],
      ['percent', '25'],
    ])
    const ok = await h.call('/admin/products/actions/discount', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', referer: 'https://example.test/admin/products' },
      body,
    })
    expect(ok.status).toBe(303)
    expect(await h.repo().find(ids.Dune)).toMatchObject({ price: 3000n })
    expect(await h.repo().find(ids.Tolkien)).toMatchObject({ price: 2250n })
  })

  test('a queued action dispatches its job with the ids, the fields and the user', async () => {
    ExportProductsJob.dispatched = []
    await h.call('/admin/products/actions/export', { method: 'POST', form: { 'ids[]': ids.Hammer as string } })
    expect(ExportProductsJob.dispatched).toEqual([{ ids: [ids.Hammer], fields: {}, by: null }])
  })

  test('actions and the policy: its method of the action name, record by record', async () => {
    const staff = { 'x-user': 'staff' }
    const body = new URLSearchParams([
      ['ids[]', ids.Hammer as string],
      ['ids[]', ids.Dune as string],
      ['percent', '50'],
    ])
    const discounted = await h.call('/admin/guarded/actions/discount', {
      method: 'POST',
      headers: { ...staff, 'content-type': 'application/x-www-form-urlencoded' },
      body,
    })
    expect(discounted.status).toBe(303)
    expect(await h.repo().find(ids.Hammer)).toMatchObject({ price: 1000n }) // a tool: not allowed
    expect(await h.repo().find(ids.Dune)).toMatchObject({ price: 1500n }) // a book: discounted
    const none = await h.call('/admin/guarded/actions/activate', {
      method: 'POST',
      headers: staff,
      form: { 'ids[]': ids.Dune as string },
    })
    expect(none.status).toBe(403) // no activate() method in the policy
    // on a record's page, only the actions the user may run on it
    const book = await page(`/admin/guarded/${ids.Dune}`, { headers: staff })
    expect(book).toContain('Lower the price?')
    expect(book).not.toContain('>Activate<')
    expect(await page(`/admin/guarded/${ids.Hammer}`, { headers: staff })).not.toContain('Lower the price?')
  })

  test('with @cslug/security, each record an action ran on is written to the audit log', async () => {
    const entries: unknown[] = []
    h.app.instance(Audit, {
      store: {},
      record: async (action: string, options: unknown) => void entries.push([action, options]),
    } as never)
    await h.call('/admin/products/actions/activate', { method: 'POST', form: { 'ids[]': ids.Hammer as string } })
    expect(entries).toEqual([['admin.products.activate', { subject: { type: 'products', id: ids.Hammer }, data: {} }]])
  })

  test('global search: a few records per resource the user may list, linked', async () => {
    const html = await page('/admin/search?q=dun')
    expect(html).toContain('Results for “dun”')
    expect(html).toContain(`<a href="/admin/products/${ids.Dune}">Dune</a>`)
    expect(html).toContain('name="q" value="dun"')
    expect(await page('/admin/search?q=zzz')).toContain('Nothing found')
  })
})
