import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { adminApp } from './support'

const hasDb = !!process.env.DATABASE_URL

describe.skipIf(!hasDb)('relations: belongsTo and hasMany (guide 33)', () => {
  let h: Awaited<ReturnType<typeof adminApp>>
  let acme = ''
  let globex = ''
  let first = ''
  beforeAll(async () => {
    h = await adminApp()
    acme = ((await h.suppliers().create({ name: 'Acme Tools' } as never)) as unknown as { id: string }).id
    globex = ((await h.suppliers().create({ name: 'Globex' } as never)) as unknown as { id: string }).id
    for (let i = 0; i < 12; i++) {
      const row = (await h.repo().create({
        name: `Item ${String(i).padStart(2, '0')}`,
        sku: `S-${i}`,
        price: 100n,
        active: true,
        category: 'tools',
        supplierId: i < 11 ? acme : globex,
      } as never)) as unknown as { id: string }
      if (i === 0) first = row.id
    }
  })
  afterAll(() => h?.drop())
  const page = async (path: string) =>
    (await (await h.call(path)).text()).replace(/<!--\[-->|<!--\]-->|<!--v-if-->|<!---->/g, '')

  test('a belongsTo column shows the related record title in the list, linked on the record page', async () => {
    const list = await page('/admin/products?sort=name&perPage=3')
    expect(list).toContain('<th scope="col">Supplier</th>')
    expect(list).toContain('<td>Acme Tools</td>')
    const show = await page(`/admin/products/${first}`)
    expect(show).toContain(`<dt>Supplier</dt><dd><a href="/admin/suppliers/${acme}">Acme Tools</a></dd>`)
  })

  test('the form: a combobox searching the related resource, with the current label; the options endpoint', async () => {
    const edit = await page(`/admin/products/${first}/edit`)
    const props = JSON.parse(
      /data-props="([^"]+)"/
        .exec(edit)?.[1]
        ?.replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&') ?? '{}',
    )
    expect(props.labels).toEqual({ supplierId: 'Acme Tools' })
    expect(props.values.supplierId).toBe(acme)
    const spec = props.fields.find((f: { name: string }) => f.name === 'supplierId')
    expect(spec.related).toEqual({ slug: 'suppliers', label: 'Supplier', options: '/admin/suppliers/options' })
    expect(edit).toContain('role="combobox"')
    const options = await (await h.call('/admin/suppliers/options?q=glo')).json()
    expect(options).toEqual([{ value: globex, label: 'Globex' }])
  })

  test('a belongsTo value must exist; a valid one is saved', async () => {
    const bad = await h.call(`/admin/products/${first}`, {
      method: 'PUT',
      headers: {
        'x-cslug-validate': 'supplierId',
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ supplierId: '01a22800-0000-7000-8000-000000000000' }),
    })
    expect(bad.status).toBe(422)
    expect(JSON.stringify(await bad.json())).toContain('Choose an existing supplier.')
    const ok = await h.call(`/admin/products/${first}`, {
      method: 'POST',
      form: {
        _method: 'PUT',
        name: 'Item 00',
        sku: 'S-0',
        price: '100',
        active: '1',
        category: 'tools',
        supplierId: globex,
      },
    })
    expect(ok.status).toBe(303)
    expect(await h.repo().find(first)).toMatchObject({ supplierId: globex })
  })

  test('hasMany: the first related records on the record page, the total, the filtered list', async () => {
    const show = await page(`/admin/suppliers/${acme}`)
    expect(show).toContain('<h3 class="cs-card__title">Products</h3><p class="cs-card__description">10 in all</p>')
    expect(show.match(/<li><a href="\/admin\/products\/[^"]+">Item /g)).toHaveLength(10)
    expect(show).not.toContain('All 10') // all shown
    // twelve for Acme now: ten listed and a link to the filtered list
    await h.repo().update(first, { supplierId: acme } as never)
    await h
      .repo()
      .create({ name: 'Extra', sku: 'S-X', price: 1n, active: true, category: 'books', supplierId: acme } as never)
    const more = await page(`/admin/suppliers/${acme}`)
    expect(more).toContain(`<a href="/admin/products?supplierId=${acme}">All 12</a>`)
    const filtered = await page(`/admin/products?supplierId=${acme}`)
    expect(filtered).toContain('12 in all')
    expect(filtered).toContain(`<input type="hidden" name="supplierId" value="${acme}">`) // kept by the filter form
  })
})
