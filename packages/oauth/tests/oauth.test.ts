import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Application, Encrypter, Logger } from '@cslug/core'
import { type HttpContext, HttpKernel, HttpProvider, json, Router } from '@cslug/http'
import {
  clearJwksCache,
  decodeJwt,
  defineProvider,
  importEs256Key,
  OAuth,
  OAuthProvider,
  type OAuthUser,
  signEs256,
  verifyIdToken,
} from '../src'

// ---- a mock identity provider behind fetch ----

type Call = { url: URL; method: string; headers: Headers; body: URLSearchParams }
let calls: Call[] = []
let routes: Record<string, (call: Call) => Response | Promise<Response>> = {}
const realFetch = globalThis.fetch
beforeEach(() => {
  calls = []
  routes = {}
  clearJwksCache()
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
    const call: Call = {
      url,
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: new URLSearchParams(init.body ? String(init.body) : ''),
    }
    calls.push(call)
    const handler = routes[`${url.origin}${url.pathname}`]
    if (!handler) return new Response('not found', { status: 404 })
    return handler(call)
  }) as typeof fetch
})
afterEach(() => {
  globalThis.fetch = realFetch
})

const rsa = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
)
const rsaJwk = { ...(await crypto.subtle.exportKey('jwk', rsa.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }
const other = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
)

const b64 = (s: string | Uint8Array) => Buffer.from(s).toString('base64url')
async function idToken(claims: Record<string, unknown>, key: CryptoKey = rsa.privateKey, kid = 'k1') {
  const head = b64(JSON.stringify({ alg: 'RS256', kid }))
  const body = b64(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 300, iat: Math.floor(Date.now() / 1000), ...claims }),
  )
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`))
  return `${head}.${body}.${b64(new Uint8Array(sig))}`
}

// ---- an app with redirect and callback routes ----

const roots: string[] = []
const apps: Application[] = []
afterEach(async () => {
  for (const app of apps.splice(0)) await app.shutdown()
})
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

async function oauthApp(oauth: Record<string, unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'cslug-oauth-'))
  roots.push(root)
  const app = new Application({
    root,
    configs: { app: { env: 'test', url: 'https://app.test', key: Encrypter.random(32) }, oauth },
  }).useProviders([HttpProvider, OAuthProvider])
  app.singleton(Logger, () => Logger.null())
  await app.start()
  apps.push(app)
  app.resolve(Router).load((r) => {
    r.get('/auth/:provider', (ctx) =>
      app
        .resolve(OAuth)
        .driver(ctx.params.provider as string)
        .redirect(ctx, { returnTo: ctx.request.query('to') }),
    )
    const callback = async (ctx: HttpContext) =>
      json(
        await app
          .resolve(OAuth)
          .driver(ctx.params.provider as string)
          .user(ctx),
      )
    r.get('/auth/:provider/callback', callback)
    r.post('/auth/:provider/callback', callback)
  })
  app.resolve(HttpKernel).compile()
  const call = (path: string, init: RequestInit = {}) =>
    app.resolve(HttpKernel).handle(
      new Request(new URL(path, 'https://app.test'), {
        ...init,
        headers: { accept: 'application/json', ...init.headers },
      }),
    )
  /** Start a sign-in: the provider's authorize URL, and the state cookie to send back. */
  const start = async (provider: string, query = '') => {
    const res = await call(`/auth/${provider}${query}`)
    expect(res.status).toBe(302)
    const setCookie = res.headers.get('set-cookie') ?? ''
    const cookie = setCookie.split(';')[0] as string
    return { authorize: new URL(res.headers.get('location') as string), cookie, setCookie }
  }
  /** Come back from the provider with this state and code. */
  const back = (provider: string, cookie: string, params: Record<string, string>) =>
    call(`/auth/${provider}/callback?${new URLSearchParams(params)}`, { headers: { cookie } })
  return { app, call, start, back }
}

const GITHUB = { github: { clientId: 'gh-id', clientSecret: 'gh-secret', redirect: '/auth/github/callback' } }

function githubRoutes() {
  routes['https://github.com/login/oauth/access_token'] = () =>
    Response.json({ access_token: 'gho_1', scope: 'read:user,user:email', token_type: 'bearer' })
  routes['https://api.github.com/user'] = () =>
    Response.json({ id: 42, login: 'ada', name: 'Ada Lovelace', email: null, avatar_url: 'https://a/ada.png' })
  routes['https://api.github.com/user/emails'] = () =>
    Response.json([
      { email: 'old@example.com', primary: false, verified: true },
      { email: 'ada@example.com', primary: true, verified: true },
    ])
}

test('GitHub: redirect with state and PKCE in an encrypted cookie; the callback exchanges the code and returns the user', async () => {
  githubRoutes()
  const { start, back } = await oauthApp({ providers: GITHUB })
  const { authorize, cookie, setCookie } = await start('github', '?to=/settings')
  expect(authorize.origin + authorize.pathname).toBe('https://github.com/login/oauth/authorize')
  const q = authorize.searchParams
  expect(q.get('client_id')).toBe('gh-id')
  expect(q.get('redirect_uri')).toBe('https://app.test/auth/github/callback')
  expect(q.get('scope')).toBe('read:user user:email')
  expect(q.get('code_challenge_method')).toBe('S256')
  expect(q.get('nonce')).toBeNull() // not OpenID Connect
  expect(setCookie).toContain('HttpOnly')
  expect(setCookie.toLowerCase()).toContain('samesite=lax')
  expect(setCookie).toContain('Path=/auth/github/callback')
  expect(setCookie).not.toContain(q.get('state') as string) // encrypted

  const res = await back('github', cookie, { code: 'c0de', state: q.get('state') as string })
  expect(res.status).toBe(200)
  const user = (await res.json()) as OAuthUser
  expect(user).toMatchObject({
    provider: 'github',
    id: '42',
    email: 'ada@example.com',
    emailVerified: true,
    name: 'Ada Lovelace',
    nickname: 'ada',
    avatar: 'https://a/ada.png',
    returnTo: '/settings',
    token: { accessToken: 'gho_1', scopes: ['read:user', 'user:email'] },
  })
  expect(res.headers.get('set-cookie')).toContain('Max-Age=0') // single use

  const exchange = calls.find((c) => c.url.pathname === '/login/oauth/access_token') as Call
  expect(exchange.body.get('code')).toBe('c0de')
  expect(exchange.body.get('client_secret')).toBe('gh-secret')
  const verifier = exchange.body.get('code_verifier') as string
  const digest = new Bun.CryptoHasher('sha256').update(verifier).digest('base64url')
  expect(digest).toBe(q.get('code_challenge') as string)
  const profile = calls.find((c) => c.url.pathname === '/user') as Call
  expect(profile.headers.get('authorization')).toBe('Bearer gho_1')
})

test('GitHub without the user:email scope: the public email, unverified', async () => {
  githubRoutes()
  routes['https://api.github.com/user'] = () => Response.json({ id: 7, login: 'bob', email: 'bob@example.com' })
  routes['https://api.github.com/user/emails'] = () => new Response('', { status: 404 })
  const { start, back } = await oauthApp({ providers: GITHUB })
  const { authorize, cookie } = await start('github')
  const user = (await (
    await back('github', cookie, { code: 'c', state: authorize.searchParams.get('state') as string })
  ).json()) as OAuthUser
  expect(user).toMatchObject({ email: 'bob@example.com', emailVerified: false, name: 'bob' })
})

test('the callback refuses a wrong state, a missing or expired cookie, and reports a denied sign-in', async () => {
  githubRoutes()
  const { start, back } = await oauthApp({ providers: GITHUB, stateTtl: 50 })
  const { authorize, cookie } = await start('github')
  const state = authorize.searchParams.get('state') as string
  const body = async (res: Response) => ({ status: res.status, text: await res.text() })

  expect(await body(await back('github', cookie, { code: 'c', state: 'forged' }))).toMatchObject({ status: 400 })
  const noCookie = await body(await back('github', '', { code: 'c', state }))
  expect(noCookie.status).toBe(400)
  expect(noCookie.text).toContain('oauth.state')
  const otherKey = await body(await back('github', 'cslug_oauth_github=v1.tampered', { code: 'c', state }))
  expect(otherKey.status).toBe(400)
  const denied = await body(await back('github', cookie, { error: 'access_denied', state }))
  expect(denied.status).toBe(400)
  expect(denied.text).toContain('oauth.denied')

  await Bun.sleep(60)
  expect((await back('github', cookie, { code: 'c', state })).status).toBe(400) // expired
  expect(calls.some((c) => c.url.pathname === '/login/oauth/access_token')).toBe(false) // never exchanged
})

test('a refused code is a 400 (invalid_grant: a reloaded callback); a provider outage a 502', async () => {
  githubRoutes()
  const { start, back } = await oauthApp({ providers: GITHUB })
  routes['https://github.com/login/oauth/access_token'] = () =>
    Response.json({ error: 'invalid_grant', error_description: 'The code has expired' })
  let s = await start('github')
  let res = await back('github', s.cookie, { code: 'c', state: s.authorize.searchParams.get('state') as string })
  expect(res.status).toBe(400)
  expect(await res.text()).toContain('oauth.exchange')
  routes['https://github.com/login/oauth/access_token'] = () => new Response('down', { status: 503 })
  s = await start('github')
  res = await back('github', s.cookie, { code: 'c', state: s.authorize.searchParams.get('state') as string })
  expect(res.status).toBe(502)
})

test('returnTo must be a path on this site', async () => {
  const { call } = await oauthApp({ providers: GITHUB })
  for (const to of ['//evil.test', 'https://evil.test', '/\\evil.test'])
    expect((await call(`/auth/github?to=${encodeURIComponent(to)}`)).status).toBe(500)
})

const GOOGLE = { google: { clientId: 'g-id', clientSecret: 'g-secret' } }
function googleRoutes(claims: (nonce: string) => Record<string, unknown>, key?: CryptoKey) {
  routes['https://www.googleapis.com/oauth2/v3/certs'] = () => Response.json({ keys: [rsaJwk] })
  routes['https://oauth2.googleapis.com/token'] = async (call) => {
    const nonce = (call as Call & { nonce?: string }).nonce ?? googleNonce
    return Response.json({ access_token: 'ya29', expires_in: 3600, id_token: await idToken(claims(nonce), key) })
  }
}
let googleNonce = ''

test('Google: OpenID Connect, the ID token verified (signature, issuer, audience, expiry, nonce)', async () => {
  const { start, back } = await oauthApp({ providers: GOOGLE })
  const sign = async (claims: (nonce: string) => Record<string, unknown>, key?: CryptoKey) => {
    googleRoutes(claims, key)
    const { authorize, cookie } = await start('google')
    googleNonce = authorize.searchParams.get('nonce') as string
    expect(authorize.searchParams.get('scope')).toBe('openid email profile')
    return back('google', cookie, { code: 'c', state: authorize.searchParams.get('state') as string })
  }
  const good = (nonce: string) => ({
    iss: 'https://accounts.google.com',
    aud: 'g-id',
    sub: '1001',
    email: 'ada@gmail.com',
    email_verified: true,
    name: 'Ada',
    picture: 'https://p/ada',
    nonce,
  })
  const res = await sign(good)
  expect(res.status).toBe(200)
  const user = (await res.json()) as OAuthUser
  expect(user).toMatchObject({
    id: '1001',
    email: 'ada@gmail.com',
    emailVerified: true,
    name: 'Ada',
    avatar: 'https://p/ada',
  })
  expect(user.token.expiresAt).toBeGreaterThan(Date.now())

  const bad: [string, (n: string) => Record<string, unknown>, CryptoKey?][] = [
    ['audience', (n) => ({ ...good(n), aud: 'someone-else' })],
    ['issuer', (n) => ({ ...good(n), iss: 'https://evil.test' })],
    ['nonce', (n) => ({ ...good(n), nonce: `${n}x` })],
    ['expired', (n) => ({ ...good(n), exp: Math.floor(Date.now() / 1000) - 120 })],
    ['bad signature', good, other.privateKey],
  ]
  for (const [why, claims, key] of bad) {
    const r = await sign(claims, key)
    expect(r.status).toBe(400)
    expect(await r.text()).toContain(why === 'bad signature' ? 'signature' : why)
  }
})

test('verifyIdToken refuses alg none and unknown keys; the keys are fetched again when a kid is new', async () => {
  routes['https://idp.test/jwks'] = () => Response.json({ keys: [rsaJwk] })
  const opts = { jwks: 'https://idp.test/jwks', issuer: 'https://idp.test', audience: 'a' }
  const none = `${b64(JSON.stringify({ alg: 'none' }))}.${b64(JSON.stringify({ iss: 'https://idp.test', aud: 'a' }))}.`
  await expect(verifyIdToken(none, opts)).rejects.toThrow('algorithm "none"')
  const token = await idToken({ iss: 'https://idp.test', aud: 'a' })
  expect((await verifyIdToken(token, opts)).aud).toBe('a')
  await expect(
    verifyIdToken(await idToken({ iss: 'https://idp.test', aud: 'a' }, rsa.privateKey, 'k2'), opts),
  ).rejects.toThrow('no signing key')
  expect(calls.filter((c) => c.url.pathname === '/jwks')).toHaveLength(2) // cached once, refetched for k2
})

test('Apple: a form_post callback (cookie SameSite=None; Secure), an ES256 client secret, the name on first sign-in', async () => {
  const ec = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', ec.privateKey)).toString('base64')
  const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----`
  const { start, call } = await oauthApp({
    providers: { apple: { clientId: 'com.app.web', teamId: 'TEAM', keyId: 'KEY', privateKey: pem } },
  })
  const { authorize, cookie, setCookie } = await start('apple')
  expect(authorize.searchParams.get('response_mode')).toBe('form_post')
  expect(authorize.searchParams.get('code_challenge')).toBeNull()
  expect(setCookie.toLowerCase()).toContain('samesite=none')
  expect(setCookie).toContain('Secure')
  const nonce = authorize.searchParams.get('nonce') as string

  routes['https://appleid.apple.com/auth/keys'] = () => Response.json({ keys: [rsaJwk] })
  let secret = ''
  routes['https://appleid.apple.com/auth/token'] = async (c) => {
    secret = c.body.get('client_secret') as string
    return Response.json({
      access_token: 'a',
      id_token: await idToken({
        iss: 'https://appleid.apple.com',
        aud: 'com.app.web',
        sub: '000123.abc',
        email: 'x@privaterelay.appleid.com',
        email_verified: 'true',
        nonce,
      }),
    })
  }
  const form = new URLSearchParams({
    code: 'c',
    state: authorize.searchParams.get('state') as string,
    user: JSON.stringify({ name: { firstName: 'Ada', lastName: 'Lovelace' } }),
  })
  const res = await call('/auth/apple/callback', {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: form,
  })
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({
    id: '000123.abc',
    email: 'x@privaterelay.appleid.com',
    emailVerified: true,
    name: 'Ada Lovelace',
  })
  const { header, claims } = decodeJwt(secret)
  expect(header).toMatchObject({ alg: 'ES256', kid: 'KEY' })
  expect(claims).toMatchObject({ iss: 'TEAM', sub: 'com.app.web', aud: 'https://appleid.apple.com' })
  const [h, c, s] = secret.split('.') as [string, string, string]
  const valid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    ec.publicKey,
    Buffer.from(s, 'base64url'),
    new TextEncoder().encode(`${h}.${c}`),
  )
  expect(valid).toBe(true)
})

test('signEs256 and importEs256Key accept a key pasted on one line with \\n', async () => {
  const ec = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', ec.privateKey)).toString('base64')
  const key = await importEs256Key(`-----BEGIN PRIVATE KEY-----\\n${pkcs8}\\n-----END PRIVATE KEY-----`)
  expect((await signEs256({ a: 1 }, key)).split('.')).toHaveLength(3)
})

test("Microsoft: the issuer must be the token's own tenant; the email is verified only with xms_edov", async () => {
  const { start, back } = await oauthApp({ providers: { microsoft: { clientId: 'm-id', clientSecret: 's' } } })
  routes['https://login.microsoftonline.com/common/discovery/v2.0/keys'] = () => Response.json({ keys: [rsaJwk] })
  const run = async (claims: Record<string, unknown>) => {
    const { authorize, cookie } = await start('microsoft')
    const nonce = authorize.searchParams.get('nonce')
    routes['https://login.microsoftonline.com/common/oauth2/v2.0/token'] = async () =>
      Response.json({ access_token: 'a', id_token: await idToken({ aud: 'm-id', sub: 's1', nonce, ...claims }) })
    return back('microsoft', cookie, { code: 'c', state: authorize.searchParams.get('state') as string })
  }
  const tid = '9188040d-6c67-4c5b-b112-36a304b66dad'
  const ok = await run({ tid, iss: `https://login.microsoftonline.com/${tid}/v2.0`, email: 'a@outlook.com' })
  expect(await ok.json()).toMatchObject({ id: 's1', email: 'a@outlook.com', emailVerified: false })
  const edov = await run({
    tid,
    iss: `https://login.microsoftonline.com/${tid}/v2.0`,
    email: 'a@x.com',
    xms_edov: true,
  })
  expect(await edov.json()).toMatchObject({ emailVerified: true })
  expect((await run({ tid, iss: 'https://login.microsoftonline.com/other/v2.0' })).status).toBe(400)
})

test('X: HTTP Basic at the token endpoint, and no email without users.email', async () => {
  const { start, back } = await oauthApp({ providers: { x: { clientId: 'x-id', clientSecret: 'x-secret' } } })
  routes['https://api.x.com/2/oauth2/token'] = () =>
    Response.json({ access_token: 'xt', scope: 'users.read tweet.read' })
  routes['https://api.x.com/2/users/me'] = () =>
    Response.json({ data: { id: '9', name: 'Ada', username: 'ada', profile_image_url: 'https://p/a' } })
  const { authorize, cookie } = await start('x')
  const res = await back('x', cookie, { code: 'c', state: authorize.searchParams.get('state') as string })
  expect(await res.json()).toMatchObject({ id: '9', email: null, emailVerified: false, nickname: 'ada' })
  const exchange = calls.find((c) => c.url.pathname === '/2/oauth2/token') as Call
  expect(exchange.headers.get('authorization')).toBe(`Basic ${btoa('x-id:x-secret')}`)
  expect(exchange.body.get('client_secret')).toBeNull()
})

test('GitLab, Discord, Facebook and LinkedIn map their profiles', async () => {
  const { app } = await oauthApp({
    providers: {
      gitlab: { clientId: 'i', baseUrl: 'https://git.example.com/' },
      discord: { clientId: 'i' },
      facebook: { clientId: 'i', version: 'v20.0' },
      linkedin: { clientId: 'i' },
    },
  })
  routes['https://git.example.com/api/v4/user'] = () =>
    Response.json({
      id: 3,
      username: 'ada',
      name: 'Ada',
      email: 'a@x.com',
      confirmed_at: '2026-01-01',
      avatar_url: 'u',
    })
  routes['https://discord.com/api/users/@me'] = () =>
    Response.json({ id: '5', username: 'ada', global_name: 'Ada', email: 'a@x.com', verified: true, avatar: 'h' })
  routes['https://graph.facebook.com/v20.0/me'] = () =>
    Response.json({ id: '6', name: 'Ada', email: 'a@x.com', picture: { data: { url: 'https://fb/p' } } })
  routes['https://api.linkedin.com/v2/userinfo'] = () =>
    Response.json({ sub: 'li', name: 'Ada', email: 'a@x.com', email_verified: true, picture: 'https://li/p' })
  const oauth = app.resolve(OAuth)
  expect(await oauth.driver('gitlab').userFromToken('t')).toMatchObject({
    id: '3',
    emailVerified: true,
    nickname: 'ada',
  })
  expect(await oauth.driver('discord').userFromToken('t')).toMatchObject({
    id: '5',
    name: 'Ada',
    emailVerified: true,
    avatar: 'https://cdn.discordapp.com/avatars/5/h.png',
  })
  expect(await oauth.driver('facebook').userFromToken('t')).toMatchObject({
    id: '6',
    emailVerified: false,
    avatar: 'https://fb/p',
  })
  expect(await oauth.driver('linkedin').userFromToken('t')).toMatchObject({ id: 'li', emailVerified: true })
  expect((await oauth.driver('gitlab').authorizeUrl()).url).toStartWith('https://git.example.com/oauth/authorize?')
  expect((await oauth.driver('facebook').authorizeUrl()).url).toContain('scope=email%2Cpublic_profile')
})

test('a custom provider with defineProvider; scopes() and with(); unknown and unconfigured providers', async () => {
  const { app } = await oauthApp({ providers: { acme: { clientId: 'acme-id' }, github: {} } })
  const oauth = app.resolve(OAuth).extend(
    'acme',
    defineProvider({
      endpoints: () => ({
        authorize: 'https://sso.acme.test/authorize',
        token: 'https://sso.acme.test/token',
        user: 'https://sso.acme.test/me',
      }),
      scopes: ['basic'],
      async profile({ get, endpoints }) {
        const me = await get(endpoints.user as string)
        return {
          id: String(me.uid),
          email: null,
          emailVerified: false,
          name: null,
          nickname: null,
          avatar: null,
          raw: me,
        }
      },
    }),
  )
  routes['https://sso.acme.test/me'] = () => Response.json({ uid: 77 })
  expect((await oauth.driver('acme').userFromToken('t')).id).toBe('77')
  const { url } = await oauth.driver('acme').scopes(['extra']).with({ prompt: 'consent' }).authorizeUrl()
  const q = new URL(url).searchParams
  expect(q.get('scope')).toBe('basic extra')
  expect(q.get('prompt')).toBe('consent')
  expect(oauth.configured).toEqual(['acme'])
  expect(() => oauth.driver('nope')).toThrow('Unknown OAuth provider "nope"')
  await expect(oauth.driver('github').authorizeUrl()).rejects.toThrow('no clientId')
})
