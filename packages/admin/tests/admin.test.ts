import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { adminApp } from './support'

const hasDb = !!process.env.DATABASE_URL

describe.skipIf(!hasDb)('the admin panel (guide 33)', () => {
  let h: Awaited<ReturnType<typeof adminApp>>
  beforeAll(async () => {
    h = await adminApp()
    for (const [i, name] of ['Hammer', 'Saw', 'Tolkien'].entries())
      await h.repo().create({
        name,
        sku: `SKU-${i}`,
        price: BigInt(1250 * (i + 1)),
        active: i !== 1,
        category: i === 2 ? 'books' : 'tools',
      } as never)
  })
  afterAll(() => h?.drop())
  // without Vue's fragment and slot markers
  const html = async (path: string, init?: Parameters<typeof h.call>[1]) =>
    (await (await h.call(path, init)).text()).replace(/<!--\[-->|<!--\]-->|<!--v-if-->|<!---->/g, '')

  test('the panel home goes to the first resource; the sidebar lists the resources by group', async () => {
    const home = await h.call('/admin')
    expect([home.status, home.headers.get('location')]).toEqual([302, '/admin/products'])
    const page = await html('/admin/products')
    expect(page).toContain('<title>Products · Shop admin</title>')
    expect(page).toContain('<p class="cs-nav-group__title">Shop</p>')
    expect(page).toContain('<a href="/admin/products" class="cs-nav-item cs-nav-item--current" aria-current="page">')
    expect(page).not.toContain('href="/admin/guarded"') // a guest may not list it (its policy)
  })

  test('the list: formatted values, search and sort, the row actions, the create button', async () => {
    const page = await html('/admin/products?sort=name')
    expect(page).toContain('3 in all')
    expect(page).toContain('€12.50')
    expect(page).toContain('<td>Books</td>')
    expect(page).toContain('<td>No</td>') // Saw is inactive
    expect(page.indexOf('Hammer')).toBeLessThan(page.indexOf('Tolkien'))
    expect(page).not.toContain('Notes') // hidden from the list
    expect(page).toContain('href="/admin/products/create"')
    expect(page).toMatch(/role="menuitem"[^>]*>.*Edit/)
    const found = await html('/admin/products?q=tolk')
    expect(found).toContain('1 in all')
  })

  test('create: the form island with each control; a valid post saves and goes to the record', async () => {
    const form = await html('/admin/products/create')
    expect(form).toContain('data-island="pkg:@cslug/admin/src/components/resource-form"')
    for (const s of [
      'name="name"',
      'name="sku"',
      'name="price"',
      'role="switch"',
      '<option value="books">Books</option>',
      '<textarea',
    ])
      expect(form).toContain(s)
    expect(form).not.toContain('name="createdAt"')
    const saved = await h.call('/admin/products', {
      method: 'POST',
      form: { name: 'Chisel', sku: 'SKU-9', price: '990', active: '1', category: 'tools', notes: '' },
    })
    expect(saved.status).toBe(303)
    const row = (await h.repo().findBy({ sku: 'SKU-9' })) as unknown as { id: string; price: bigint; notes: null }
    expect(saved.headers.get('location')).toBe(`/admin/products/${row.id}`)
    expect([row.price, row.notes]).toEqual([990n, null])
    expect(await html(`/admin/products/${row.id}`)).toContain('Product created.')
  })

  test('validation: the fields rules and unique(); a failed plain post comes back with the input and errors', async () => {
    const bad = await h.call('/admin/products', {
      method: 'POST',
      form: { name: 'A', sku: 'SKU-0', price: '1', category: 'toys' },
    })
    expect(bad.status).toBe(303)
    const again = await html('/admin/products/create')
    const props = JSON.parse(
      /data-props="([^"]+)"/
        .exec(again)?.[1]
        ?.replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&') ?? '{}',
    )
    expect(props.values).toMatchObject({ name: 'A', sku: 'SKU-0' })
    expect(Object.keys(props.errors).sort()).toEqual(['category', 'name', 'sku'])
    expect(props.errors.sku).toBe('This sku is already taken.')
  })

  test('live validation: the store handler answers a validate-only request for one field', async () => {
    const res = await h.call('/admin/products', {
      method: 'POST',
      headers: { 'x-cslug-validate': 'sku', accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ sku: 'SKU-1' }),
    })
    expect(res.status).toBe(422)
    expect(JSON.stringify(await res.json())).toContain('already taken')
    const ok = await h.call('/admin/products', {
      method: 'POST',
      headers: { 'x-cslug-validate': 'sku', accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ sku: 'SKU-NEW' }),
    })
    expect(ok.status).toBe(204)
  })

  test('detail, edit (its own sku is not "taken"), update, delete', async () => {
    const hammer = (await h.repo().findBy({ sku: 'SKU-0' })) as unknown as { id: string }
    const show = await html(`/admin/products/${hammer.id}`)
    expect(show).toContain('<h1 class="cs-page-header__title">Hammer</h1>')
    expect(show).toMatch(/<dt>Price<\/dt><dd>€12\.50<\/dd>/)
    expect(show).toContain('<dt>Notes</dt><dd>—</dd>')
    const edit = await html(`/admin/products/${hammer.id}/edit`)
    expect(edit).toContain('&quot;price&quot;:1250')
    const updated = await h.call(`/admin/products/${hammer.id}`, {
      method: 'POST',
      form: { _method: 'PUT', name: 'Big hammer', sku: 'SKU-0', price: '1500', category: 'tools', notes: 'heavy' },
    })
    expect(updated.status).toBe(303)
    expect(await h.repo().find(hammer.id)).toMatchObject({
      name: 'Big hammer',
      price: 1500n,
      notes: 'heavy',
      active: false,
    })
    const gone = await h.call(`/admin/products/${hammer.id}`, { method: 'POST', form: { _method: 'DELETE' } })
    expect([gone.status, gone.headers.get('location')]).toEqual([303, '/admin/products'])
    expect(await h.repo().find(hammer.id)).toBeNull()
    expect((await h.call(`/admin/products/${hammer.id}`)).status).toBe(404)
  })

  test('policies: a missing method refuses, before() decides for admins, per-row abilities in the list', async () => {
    const staff = { 'x-user': 'staff' }
    const saw = (await h.repo().findBy({ sku: 'SKU-1' })) as unknown as { id: string }
    const tolkien = (await h.repo().findBy({ sku: 'SKU-2' })) as unknown as { id: string }
    expect((await h.call('/admin/guarded')).status).toBe(403) // a guest
    const list = await html('/admin/guarded', { headers: staff })
    expect(list).not.toContain('/admin/guarded/create') // create() is false
    expect(list).not.toContain('Delete') // no delete() method
    expect((await h.call('/admin/guarded/create', { headers: staff })).status).toBe(403)
    expect((await h.call(`/admin/guarded/${saw.id}/edit`, { headers: staff })).status).toBe(403) // inactive
    expect((await h.call(`/admin/guarded/${tolkien.id}/edit`, { headers: staff })).status).toBe(200)
    const del = await h.call(`/admin/guarded/${tolkien.id}`, {
      method: 'POST',
      headers: staff,
      form: { _method: 'DELETE' },
    })
    expect(del.status).toBe(403)
    // an admin: before() allows everything, even without a delete() method
    expect((await h.call('/admin/guarded/create', { headers: { 'x-user': 'admin' } })).status).toBe(200)
    expect(await html('/admin/guarded', { headers: { 'x-user': 'admin' } })).toContain('Delete')
  })
})
