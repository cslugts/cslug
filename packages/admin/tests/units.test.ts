import { afterAll, expect, test } from 'bun:test'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { v } from '@cslug/validation'
import { field } from '../src/field'
import { resourceSource } from '../src/provider'
import { products } from './fixture/app/tables/product-table'

const FIXTURE = `${import.meta.dir}/fixture`
afterAll(() => rmSync(join(FIXTURE, 'public'), { recursive: true, force: true }))

test('fields: labels, places, required, and the input schema of each type', async () => {
  const name = field.text('firstName')
  expect([name.title, name.required, name.shownOn('index'), name.editable('create')]).toEqual([
    'First name',
    true,
    true,
    true,
  ])
  expect(field.id().editable('update')).toBe(false)
  expect(field.datetime('createdAt').readonly().editable('update')).toBe(false)
  expect(field.textarea('notes').hideFromIndex().shownOn('index')).toBe(false)
  expect(field.text('nick').nullable().required).toBe(false)
  expect(field.boolean('active').required).toBe(false)
  const check = (f: ReturnType<typeof field.text>, input: unknown) =>
    v.object({ x: f.inputSchema() }).safeParse({ x: input })
  expect(check(field.money('price', { currency: 'EUR' }), '1250')).toEqual({ success: true, data: { x: 1250 } })
  expect(check(field.boolean('on'), undefined)).toEqual({ success: true, data: { x: false } })
  expect(check(field.select('kind', ['a', 'b']), 'c').success).toBe(false)
  expect(check(field.select('kind', { a: 'Alpha' }), 'a')).toEqual({ success: true, data: { x: 'a' } })
  expect(check(field.text('nick').nullable(), undefined).success).toBe(true)
  expect(check(field.text('name').rules(v.string().min(3)), 'ab').success).toBe(false)
  expect(field.select('kind', ['in_review']).spec().options).toEqual([{ value: 'in_review', label: 'In review' }])
})

test('make:admin-resource: a field per column, secrets and soft deletes left out', () => {
  const source = resourceSource('Product', products as never)
  expect(source).toContain("import { ProductRepository } from '#app/repositories/product-repository'")
  expect(source).toContain('export const ProductResource = defineResource(ProductRepository, {')
  expect(source).toContain('  title: (row) => row.name,')
  for (const line of [
    "field.id('id')",
    "field.text('name').sortable().searchable()",
    "field.text('sku')",
    "field.money('price', { currency: 'USD' })", // a bigint named like money
    "field.boolean('active')",
    "field.select('category', ['tools', 'books'])",
    "field.textarea('notes').hideFromIndex().nullable()",
    "field.datetime('createdAt').sortable().readonly()",
  ])
    expect(source).toContain(`    ${line},`)
  expect(source).not.toContain('passwordHash')
  expect(source).toContain(
    "field.text('supplierId').nullable(), // or field.belongsTo('supplierId', () => SupplierResource)",
  )
})

test('the browser build: the form island inside the package views is built', async () => {
  const script = `import { buildAssets } from '@cslug/vue/build'
const r = await buildAssets({ root: ${JSON.stringify(FIXTURE)} })
console.log(JSON.stringify(r.manifest))`
  const proc = Bun.spawn([process.execPath, '-e', script], { cwd: FIXTURE, stdout: 'pipe', stderr: 'pipe' })
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  if (code !== 0) throw new Error(err)
  const manifest = JSON.parse(out.trim().split('\n').at(-1) as string)
  const island = manifest.islands['pkg:@cslug/admin/src/components/resource-form'] as string
  expect(island).toBeString()
  const js = readFileSync(join(FIXTURE, 'public', island), 'utf8')
  expect(js).not.toContain('node:')
}, 60_000)
