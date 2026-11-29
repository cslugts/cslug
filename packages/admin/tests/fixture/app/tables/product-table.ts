import { bigint, boolean, id, table, text, timestamps } from '@cslug/database'

export const products = table('admin_products', {
  id: id(),
  name: text(),
  sku: text().unique(),
  price: bigint(),
  active: boolean().default(true),
  category: text().oneOf(['tools', 'books']),
  notes: text().nullable(),
  passwordHash: text().nullable(),
  ...timestamps(),
})
