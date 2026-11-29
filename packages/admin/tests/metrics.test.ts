import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ConsoleIO } from '@cslug/core'
import { Database, sql } from '@cslug/database'
import { AdminPublishCommand, publishedView } from '../src/provider'
import { adminApp, dashboard, FIXTURE, metric, ProductRepository } from './support'

const hasDb = !!process.env.DATABASE_URL
const COPIES = join(FIXTURE, 'resources/views/admin')

describe.skipIf(!hasDb)('dashboards and metrics (guide 33)', () => {
  let h: Awaited<ReturnType<typeof adminApp>>
  beforeAll(async () => {
    h = await adminApp({
      dashboards: [
        dashboard('Overview', [
          metric.value('Products', ProductRepository, { count: true }),
          metric.value('Revenue', ProductRepository, {
            sum: 'price',
            range: '30d',
            compare: true,
            format: 'money',
            currency: 'EUR',
          }),
          metric.trend('New products', ProductRepository, { by: 'day', days: 6, chart: 'bar' }),
          metric.partition('Categories', ProductRepository, {
            column: 'category',
            labels: { tools: 'Tools', books: 'Books' },
          }),
          metric.table('Latest', ProductRepository, { columns: ['name', 'sku'], limit: 2 }),
        ]),
        dashboard('Empty', []),
      ],
    })
    const rows: [string, number, string, boolean, number][] = [
      ['Hammer', 1000, 'tools', true, 0],
      ['Saw', 2000, 'tools', false, 2],
      ['Dune', 3000, 'books', true, 5],
      ['Old', 4000, 'books', true, 40], // the previous 30 days
    ]
    for (const [i, [name, price, category, active, daysAgo]] of rows.entries()) {
      const p = (await h
        .repo()
        .create({ name, sku: `M-${i}`, price: BigInt(price), active, category } as never)) as unknown as { id: string }
      await h.app
        .resolve(Database)
        .exec(sql`update admin_products set created_at = now() - make_interval(days => ${daysAgo}) where id = ${p.id}`)
    }
  })
  afterAll(() => h?.drop())
  const page = async (path: string) =>
    (await (await h.call(path)).text()).replace(/<!--\[-->|<!--\]-->|<!--v-if-->|<!---->/g, '')

  test('the first dashboard is the home page; the dashboards are in the sidebar', async () => {
    const html = await page('/admin')
    expect(html).toContain('<title>Overview · Shop admin</title>')
    expect(html).toContain('<a href="/admin/dashboards/overview" class="cs-nav-item')
    expect(html).toContain('href="/admin/dashboards/empty"')
    expect((await h.call('/admin/dashboards/nope')).status).toBe(404)
  })

  test('value metrics: a count; a sum over 30 days compared with the 30 before', async () => {
    const html = await page('/admin')
    expect(html).toMatch(/<p class="cs-stat__label">Products<\/p><p class="cs-stat__value">4<\/p>/)
    // last 30 days: 1000 + 2000 + 3000 minor units = €60.00; the 30 before: €40.00 → +50%
    expect(html).toMatch(/<p class="cs-stat__label">Revenue<\/p><p class="cs-stat__value">€60\.00<\/p>/)
    expect(html).toContain('+50%')
    expect(html).toContain('last 30d')
  })

  test('trend, partition and table metrics', async () => {
    const html = await page('/admin')
    expect(html).toContain('<h3 class="cs-card__title">New products</h3>')
    expect(html.match(/<rect class="cs-chart__bar"/g)?.length).toBeGreaterThanOrEqual(6) // a bar per day, empty days too
    expect(html).toContain('Books <span class="cs-pie__pct">50%</span>')
    expect(html).toMatch(
      /<thead><tr><th scope="col">name<\/th><th scope="col">sku<\/th><\/tr><\/thead><tbody><tr><td>Hammer<\/td>/,
    )
  })

  test("a resource's metrics are above its list, on the resource's repository", async () => {
    expect(await page('/admin/products')).toMatch(
      /<p class="cs-stat__label">Active products<\/p><p class="cs-stat__value">3<\/p>/,
    )
  })

  test('admin:publish copies the pages with package imports; the panel uses a copy when there is one', async () => {
    const source = publishedView('show.vue')
    expect(source).toContain("import AdminLayout from '@cslug/admin/components/admin-layout.vue'")
    expect(source).toContain("import { displayValue } from '@cslug/admin'")
    expect(source).not.toContain("'../")
    rmSync(COPIES, { recursive: true, force: true })
    try {
      class IO extends ConsoleIO {
        override write() {}
      }
      h.app.singleton(ConsoleIO, () => new IO())
      await new AdminPublishCommand().handle({ force: false })
      expect(['dashboard', 'form', 'index', 'search', 'show'].every((n) => existsSync(join(COPIES, `${n}.vue`)))).toBe(
        true,
      )
      const show = join(COPIES, 'show.vue')
      writeFileSync(
        show,
        readFileSync(show, 'utf8').replace(
          '<PageHeader :title="title">',
          '<p class="mine">My page</p><PageHeader :title="title">',
        ),
      )
      const hammer = (await h.repo().findBy({ sku: 'M-0' })) as unknown as { id: string }
      expect(await page(`/admin/products/${hammer.id}`)).toContain('<p class="mine">My page</p>')
    } finally {
      rmSync(COPIES, { recursive: true, force: true })
      mkdirSync(join(FIXTURE, 'resources'), { recursive: true })
    }
  })
})
