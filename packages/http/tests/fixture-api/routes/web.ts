import { defineRoutes } from '../../../src'

/** Web routes for the CSRF exception test: a provider's callback POSTs without the session's token. */
export default defineRoutes((r) => {
  r.post('/auth/apple/callback', () => ({ ok: true }))
  r.post('/settings', () => ({ ok: true }))
})
