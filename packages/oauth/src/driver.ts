import { createHash } from 'node:crypto'
import { type Application, CslugError, Encrypter, parseDuration, safeEqual } from '@cslug/core'
import { type HttpContext, type Redirect, redirect } from '@cslug/http'
import { OAuthError } from './errors'
import { verifyIdToken } from './jwt'

export { OAuthError }

import type { Endpoints, OAuthToken, OAuthUser, ProviderConfig, ProviderDefinition } from './types'

type State = { p: string; s: string; v?: string; n?: string; r?: string; at: number }

/** Only a path on this site: `/settings`, never `//evil.com` or `https://…`. */
export const isLocalPath = (p: unknown): p is string =>
  typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/\\')

const challenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')

/**
 * One provider's sign-in: `redirect(ctx)` sends the user to the provider, `user(ctx)` (in the callback) checks the
 * answer and returns who signed in. Get one from `oauth.driver('github')`; `scopes()` and `with()` return a copy.
 */
export class OAuthDriver {
  constructor(
    readonly name: string,
    private readonly definition: ProviderDefinition,
    protected readonly config: ProviderConfig,
    private readonly app: Application,
    private readonly options: {
      stateTtl: number
      extraScopes?: string[]
      replaceScopes?: string[]
      params?: Record<string, string>
    } = {
      stateTtl: 600_000,
    },
  ) {}

  /** Ask for these scopes too (`replace: true` instead of the defaults). */
  scopes(scopes: string[], { replace = false } = {}): OAuthDriver {
    return this.copy(
      replace
        ? { replaceScopes: scopes, extraScopes: undefined }
        : { extraScopes: [...(this.options.extraScopes ?? []), ...scopes] },
    )
  }

  /** Extra authorize URL parameters: `with({ prompt: 'select_account', login_hint: email })`. */
  with(params: Record<string, string>): OAuthDriver {
    return this.copy({ params: { ...this.options.params, ...params } })
  }

  private copy(change: Partial<OAuthDriver['options']>): OAuthDriver {
    return new OAuthDriver(this.name, this.definition, this.config, this.app, { ...this.options, ...change })
  }

  get endpoints(): Endpoints {
    return this.definition.endpoints(this.config)
  }

  private get cookieName() {
    return `cslug_oauth_${this.name.replace(/[^A-Za-z0-9_-]/g, '_')}`
  }

  private get formPost() {
    return this.definition.responseMode === 'form_post'
  }

  private get usesNonce() {
    return this.definition.nonce ?? Boolean(this.endpoints.jwks)
  }

  private clientId(): string {
    const id = this.config.clientId
    if (!id)
      throw new CslugError(
        'oauth.not_configured',
        `OAuth provider "${this.name}" has no clientId: set it in config/oauth.ts (providers.${this.name})`,
      )
    return id
  }

  /** The callback URL sent to the provider: `redirect` from the config, made absolute with `APP_URL`. */
  redirectUri(): string {
    const target = this.config.redirect ?? `/auth/${this.name}/callback`
    if (/^https?:\/\//.test(target)) return target
    const base = this.app.config<string | undefined>('app.url')
    if (!base)
      throw new CslugError(
        'oauth.no_app_url',
        `The ${this.name} callback needs APP_URL (config app.url) to be absolute`,
      )
    return new URL(target, base).toString()
  }

  private grantedScopes(): string[] {
    const base = this.options.replaceScopes ?? this.config.scopes ?? this.definition.scopes
    return [...new Set([...base, ...(this.options.extraScopes ?? [])])]
  }

  /** The provider's authorize URL, and the state to keep until the callback. */
  async authorizeUrl(options: { returnTo?: string } = {}): Promise<{ url: string; state: State }> {
    const random = () => Encrypter.random(32)
    const state: State = { p: this.name, s: random(), at: Date.now() }
    if (this.definition.pkce !== false) state.v = random()
    if (this.usesNonce) state.n = random()
    if (options.returnTo !== undefined) {
      if (!isLocalPath(options.returnTo))
        throw new CslugError('oauth.return_to', `returnTo must be a path on this site, not "${options.returnTo}"`)
      state.r = options.returnTo
    }
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId(),
      redirect_uri: this.redirectUri(),
      scope: this.grantedScopes().join(this.definition.scopeSeparator ?? ' '),
      state: state.s,
    })
    if (state.v) {
      params.set('code_challenge', challenge(state.v))
      params.set('code_challenge_method', 'S256')
    }
    if (state.n) params.set('nonce', state.n)
    if (this.formPost) params.set('response_mode', 'form_post')
    for (const [k, v] of Object.entries({ ...this.definition.authorizeParams?.(this.config), ...this.options.params }))
      params.set(k, v)
    const url = new URL(this.endpoints.authorize)
    for (const [k, v] of params) url.searchParams.set(k, v)
    return { url: url.toString(), state }
  }

  private cookieOptions(maxAge: number) {
    return {
      maxAge,
      httpOnly: true,
      path: new URL(this.redirectUri()).pathname,
      // a form_post callback is a cross-site POST: only a SameSite=None cookie comes with it (and None needs Secure)
      ...(this.formPost ? { sameSite: 'none' as const, secure: true } : { sameSite: 'lax' as const }),
    }
  }

  /** Send the user to the provider. The state, PKCE verifier and nonce go in an encrypted cookie for the callback. */
  async redirect(ctx: HttpContext, options: { returnTo?: string } = {}): Promise<Redirect> {
    const { url, state } = await this.authorizeUrl(options)
    const sealed = this.app.resolve(Encrypter).encrypt(JSON.stringify(state))
    ctx.response.cookie(this.cookieName, sealed, this.cookieOptions(Math.ceil(this.options.stateTtl / 1000)))
    return redirect().away(url)
  }

  /** In the callback: check the answer against the cookie, exchange the code, and return who signed in. */
  async user(ctx: HttpContext): Promise<OAuthUser> {
    const input: Record<string, unknown> =
      ctx.request.method === 'POST'
        ? { ...(await ctx.request.body()) }
        : Object.fromEntries(ctx.request.url.searchParams)
    const sealed = ctx.request.cookie(this.cookieName)
    if (sealed !== undefined) ctx.response.cookie(this.cookieName, '', this.cookieOptions(0)) // single use

    if (typeof input.error === 'string') {
      const denied = input.error === 'access_denied' || input.error === 'user_cancelled_authorize'
      throw new OAuthError(
        denied ? 'oauth.denied' : 'oauth.provider_error',
        denied
          ? `The ${this.name} sign-in was cancelled`
          : `${this.name} answered ${input.error}${input.error_description ? `: ${String(input.error_description)}` : ''}`,
      )
    }
    const state = this.openState(sealed)
    if (typeof input.state !== 'string' || !safeEqual(input.state, state.s))
      throw new OAuthError('oauth.state', `The ${this.name} sign-in does not match this browser: start it again`)
    if (typeof input.code !== 'string' || !input.code)
      throw new OAuthError('oauth.no_code', `${this.name} sent no code`)

    const raw = await this.exchange(input.code, state.v)
    const token = this.toToken(raw)
    const claims = await this.claims(token, state.n)
    const callback = Object.fromEntries(Object.entries(input).filter(([k]) => !['code', 'state'].includes(k)))
    const user = await this.profile(token, claims, callback)
    return state.r === undefined ? user : { ...user, returnTo: state.r }
  }

  /** Who owns an access token obtained elsewhere (a mobile app's sign-in): the provider's profile endpoint. */
  async userFromToken(accessToken: string): Promise<OAuthUser> {
    if (!this.endpoints.user)
      throw new CslugError('oauth.unsupported', `${this.name} has no profile endpoint: use userFromIdToken()`)
    return this.profile({ accessToken, scopes: [] }, undefined, {})
  }

  /** Who an ID token belongs to (Sign in with Apple on iOS, Google One Tap), after verifying it. */
  async userFromIdToken(idToken: string, options: { nonce?: string } = {}): Promise<OAuthUser> {
    const claims = await this.claims({ accessToken: '', scopes: [], idToken }, options.nonce)
    if (!claims) throw new CslugError('oauth.unsupported', `${this.name} does not use ID tokens`)
    return this.profile({ accessToken: '', scopes: [], idToken }, claims, {})
  }

  private openState(sealed: string | undefined): State {
    const expired = () =>
      new OAuthError(
        'oauth.state',
        `The ${this.name} sign-in expired or was started in another browser: start it again`,
      )
    if (!sealed) throw expired()
    let state: State
    try {
      state = JSON.parse(this.app.resolve(Encrypter).decrypt(sealed)) as State
    } catch {
      throw expired()
    }
    if (state.p !== this.name || Date.now() - state.at > this.options.stateTtl) throw expired()
    return state
  }

  private async exchange(code: string, verifier: string | undefined): Promise<Record<string, unknown>> {
    const clientId = this.clientId()
    const secret = this.definition.clientSecret
      ? await this.definition.clientSecret(this.config)
      : this.config.clientSecret
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri() })
    if (verifier) body.set('code_verifier', verifier)
    const headers: Record<string, string> = {
      accept: 'application/json',
      'content-type': 'application/x-www-form-urlencoded',
    }
    if (this.definition.tokenAuth === 'basic')
      headers.authorization = `Basic ${btoa(`${encodeURIComponent(clientId)}:${encodeURIComponent(secret ?? '')}`)}`
    else {
      body.set('client_id', clientId)
      if (secret) body.set('client_secret', secret)
    }
    const url = this.endpoints.token
    let res: Response
    try {
      res = await fetch(url, { method: 'POST', headers, body })
    } catch (cause) {
      throw new OAuthError('oauth.exchange', `Could not reach ${new URL(url).host}`, 502, { cause })
    }
    const text = await res.text()
    let data: Record<string, unknown>
    try {
      data = JSON.parse(text) as Record<string, unknown>
    } catch {
      data = Object.fromEntries(new URLSearchParams(text)) // older endpoints answer form-encoded
    }
    if (!res.ok || typeof data.error === 'string' || typeof data.access_token !== 'string') {
      const why =
        typeof data.error === 'string'
          ? `${data.error}${data.error_description ? `: ${data.error_description}` : ''}`
          : `status ${res.status}`
      // invalid_grant: the code was used already or expired (a reload of the callback)
      throw new OAuthError(
        'oauth.exchange',
        `${this.name} refused the sign-in code (${why})`,
        data.error === 'invalid_grant' ? 400 : 502,
      )
    }
    return data
  }

  private toToken(data: Record<string, unknown>): OAuthToken {
    const scope = typeof data.scope === 'string' ? data.scope : undefined
    return {
      accessToken: data.access_token as string,
      ...(typeof data.refresh_token === 'string' ? { refreshToken: data.refresh_token } : {}),
      ...(data.expires_in !== undefined ? { expiresAt: Date.now() + Number(data.expires_in) * 1000 } : {}),
      scopes: scope ? scope.split(/[ ,]+/).filter(Boolean) : this.grantedScopes(),
      ...(typeof data.id_token === 'string' ? { idToken: data.id_token } : {}),
    }
  }

  private async claims(token: OAuthToken, nonce: string | undefined) {
    const { jwks, issuer } = this.endpoints
    if (!token.idToken || !jwks || !issuer) return undefined
    return verifyIdToken(token.idToken, { jwks, issuer, audience: this.clientId(), nonce })
  }

  private async profile(
    token: OAuthToken,
    claims: Record<string, unknown> | undefined,
    callback: Record<string, unknown>,
  ) {
    const get = async <T>(url: string, headers: Record<string, string> = {}): Promise<T> => {
      let res: Response
      try {
        res = await fetch(url, {
          headers: {
            accept: 'application/json',
            authorization: `Bearer ${token.accessToken}`,
            'user-agent': 'cslug',
            ...headers,
          },
        })
      } catch (cause) {
        throw new OAuthError('oauth.profile', `Could not reach ${new URL(url).host}`, 502, { cause })
      }
      if (!res.ok)
        throw new OAuthError(
          'oauth.profile',
          `${new URL(url).host} answered ${res.status} for the profile`,
          res.status === 401 ? 401 : 502,
        )
      return (await res.json()) as T
    }
    const profile = await this.definition.profile({
      token,
      claims,
      config: this.config,
      endpoints: this.endpoints,
      callback,
      get,
    })
    return { provider: this.name, ...profile, token } satisfies OAuthUser
  }
}

export const stateTtl = (value: string | number | undefined) => (value === undefined ? 600_000 : parseDuration(value))
