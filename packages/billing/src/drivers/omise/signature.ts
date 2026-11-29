import { createHmac } from 'node:crypto'
import { safeEqual } from '@cslug/core'

const key = (secret: string) => Buffer.from(secret, 'base64')

/**
 * Check Omise's webhook signature: `Omise-Signature` holds one hex HMAC-SHA256 per active secret (two while
 * rotating), of `${Omise-Signature-Timestamp}.${rawBody}`, keyed with the base64-decoded secret. The timestamp must
 * be within `tolerance` seconds of `now`.
 */
export function verifyOmiseSignature(
  signature: string | undefined,
  timestamp: string | undefined,
  rawBody: string,
  secrets: readonly string[],
  options: { now?: number; tolerance?: number } = {},
): boolean {
  if (!signature || !timestamp || !/^\d+$/.test(timestamp) || !secrets.length) return false
  const now = Math.floor((options.now ?? Date.now()) / 1000)
  if (Math.abs(now - Number(timestamp)) > (options.tolerance ?? 300)) return false
  const given = signature.split(',').map((s) => s.trim())
  for (const secret of secrets) {
    const expected = createHmac('sha256', key(secret)).update(`${timestamp}.${rawBody}`).digest('hex')
    if (given.some((s) => safeEqual(s, expected))) return true
  }
  return false
}

/** The headers Omise would send with this body (tests). */
export function signOmisePayload(
  rawBody: string,
  secret: string,
  timestamp = Math.floor(Date.now() / 1000),
): { 'omise-signature': string; 'omise-signature-timestamp': string } {
  const signature = createHmac('sha256', key(secret)).update(`${timestamp}.${rawBody}`).digest('hex')
  return { 'omise-signature': signature, 'omise-signature-timestamp': String(timestamp) }
}
