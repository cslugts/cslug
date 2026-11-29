import { createHmac } from 'node:crypto'
import { safeEqual } from '@cslug/core'

/**
 * Check a `Stripe-Signature` header (`t=…,v1=…[,v1=…][,v0=…]`) against one or more signing secrets: HMAC-SHA256 of
 * `${t}.${rawBody}`, any `v1` matching any secret, `t` within `tolerance` seconds of `now`.
 */
export function verifyStripeSignature(
  header: string | undefined,
  rawBody: string,
  secrets: readonly string[],
  options: { now?: number; tolerance?: number } = {},
): boolean {
  if (!header || !secrets.length) return false
  let timestamp: string | undefined
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const key = part.slice(0, i).trim()
    const value = part.slice(i + 1).trim()
    if (key === 't') timestamp = value
    else if (key === 'v1') signatures.push(value)
  }
  if (!timestamp || !/^\d+$/.test(timestamp) || !signatures.length) return false
  const now = Math.floor((options.now ?? Date.now()) / 1000)
  if (Math.abs(now - Number(timestamp)) > (options.tolerance ?? 300)) return false
  for (const secret of secrets) {
    const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex')
    if (signatures.some((s) => safeEqual(s, expected))) return true
  }
  return false
}

/** The `Stripe-Signature` header Stripe would send for this body (tests, the Stripe CLI's role). */
export function signStripePayload(rawBody: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const signature = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex')
  return `t=${timestamp},v1=${signature}`
}
