import { bigint, boolean, id, table, text, timestamps, uuid } from '@cslug/database'

export const products = table('admin_products', {
  id: id(),
  name: text(),
  sku: text().unique(),
  price: bigint(),
  active: boolean().default(true),
  category: text().oneOf(['tools', 'books']),
  notes: text().nullable(),
  supplierId: uuid().nullable(),
  passwordHash: text().nullable(),
  ...timestamps(),
})

export const suppliers = table('admin_suppliers', {
  id: id(),
  name: text(),
})
