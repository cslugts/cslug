import { OAuthError } from './errors'

/** JSON Web Tokens, as much as OpenID Connect needs: verify an ID token (RS256, ES256) and sign ES256 (Apple). */

type Jwk = JsonWebKey & { kid?: string; alg?: string }
type Claims = Record<string, unknown>

const b64 = (data: Uint8Array | string) =>
  Buffer.from(typeof data === 'string' ? new TextEncoder().encode(data) : data).toString('base64url')
const unb64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'))

const invalid = (why: string) => new OAuthError('oauth.id_token', `Invalid ID token: ${why}`)

/** The header and claims of a JWT, unverified. */
export function decodeJwt(token: string): { header: Claims; claims: Claims } {
  const [h, c, s] = token.split('.')
  if (!h || !c || s === undefined) throw invalid('not a JWT')
  try {
    return {
      header: JSON.parse(Buffer.from(h, 'base64url').toString()) as Claims,
      claims: JSON.parse(Buffer.from(c, 'base64url').toString()) as Claims,
    }
  } catch {
    throw invalid('not a JWT')
  }
}

const ALGS = {
  RS256: { import: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, verify: { name: 'RSASSA-PKCS1-v1_5' } },
  ES256: { import: { name: 'ECDSA', namedCurve: 'P-256' }, verify: { name: 'ECDSA', hash: 'SHA-256' } },
} as const

const JWKS_TTL = 60 * 60 * 1000
const jwksCache = new Map<string, { keys: Jwk[]; at: number }>()

async function fetchJwks(url: string): Promise<Jwk[]> {
  const res = await fetch(url, { headers: { accept: 'application/json' } })
  if (!res.ok)
    throw new OAuthError('oauth.jwks', `${new URL(url).host} answered ${res.status} for its signing keys`, 502)
  const { keys } = (await res.json()) as { keys?: Jwk[] }
  if (!Array.isArray(keys)) throw new OAuthError('oauth.jwks', `No keys at ${url}`, 502)
  jwksCache.set(url, { keys, at: Date.now() })
  return keys
}

/** The key with this `kid`: from the cache, else fetched again (providers rotate their keys). */
async function signingKey(url: string, kid: unknown): Promise<Jwk> {
  const cached = jwksCache.get(url)
  const fresh = cached && Date.now() - cached.at < JWKS_TTL
  const find = (keys: Jwk[]) => keys.find((k) => (kid === undefined ? true : k.kid === kid))
  const key = (fresh && find(cached.keys)) || find(await fetchJwks(url))
  if (!key) throw invalid(`no signing key "${String(kid)}"`)
  return key
}

/** Forget cached signing keys (tests). */
export const clearJwksCache = () => jwksCache.clear()

export type VerifyOptions = {
  jwks: string
  issuer: string | ((iss: string, claims: Claims) => boolean)
  audience: string
  /** Required when the authorize request sent one. */
  nonce?: string
  now?: number
  /** Clock skew allowed on `exp`, `iat`, `nbf`, in seconds (default 60). */
  skew?: number
}

/** Verify an ID token's signature (JWKS) and its `iss`, `aud`, `exp`, `nbf` and `nonce`; its claims. */
export async function verifyIdToken(token: string, options: VerifyOptions): Promise<Claims> {
  const { header, claims } = decodeJwt(token)
  const alg = ALGS[header.alg as keyof typeof ALGS]
  if (!alg) throw invalid(`algorithm "${String(header.alg)}" is not accepted`)
  const jwk = await signingKey(options.jwks, header.kid)
  const key = await crypto.subtle.importKey('jwk', jwk, alg.import, false, ['verify'])
  const [h, c, s] = token.split('.') as [string, string, string]
  const ok = await crypto.subtle.verify(alg.verify, key, unb64(s), new TextEncoder().encode(`${h}.${c}`))
  if (!ok) throw invalid('bad signature')

  const now = Math.floor((options.now ?? Date.now()) / 1000)
  const skew = options.skew ?? 60
  const iss = String(claims.iss ?? '')
  const issuerOk = typeof options.issuer === 'string' ? iss === options.issuer : options.issuer(iss, claims)
  if (!issuerOk) throw invalid(`issuer "${iss}"`)
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (!aud.includes(options.audience)) throw invalid('audience')
  if (typeof claims.exp !== 'number' || claims.exp + skew < now) throw invalid('expired')
  if (typeof claims.nbf === 'number' && claims.nbf - skew > now) throw invalid('not yet valid')
  if (options.nonce !== undefined && claims.nonce !== options.nonce) throw invalid('nonce')
  return claims
}

/** Import a PKCS#8 PEM private key (Apple's `.p8` file) for ES256. */
export function importEs256Key(pem: string): Promise<CryptoKey> {
  const body = pem
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '')
    .replace(/\\n/g, '') // a key pasted into .env on one line
    .replace(/\s+/g, '')
  return crypto.subtle.importKey('pkcs8', unb64(body), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
}

/** Sign claims as an ES256 JWT. */
export async function signEs256(claims: Claims, key: CryptoKey, kid?: string): Promise<string> {
  const head = b64(JSON.stringify({ alg: 'ES256', typ: 'JWT', ...(kid ? { kid } : {}) }))
  const body = b64(JSON.stringify(claims))
  // Web Crypto's ECDSA signature is r‖s, the JOSE format
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(`${head}.${body}`),
  )
  return `${head}.${body}.${b64(new Uint8Array(sig))}`
}
