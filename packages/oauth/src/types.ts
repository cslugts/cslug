/** The tokens a provider returned. */
export type OAuthToken = {
  accessToken: string
  refreshToken?: string
  /** Epoch milliseconds, when the provider gave `expires_in`. */
  expiresAt?: number
  /** The scopes granted (or, when the provider does not say, the ones asked for). */
  scopes: string[]
  /** The OpenID Connect ID token, when there was one. */
  idToken?: string
}

/** The person who signed in, as the provider describes them. */
export type OAuthUser = {
  provider: string
  /** The provider's stable id for this person (a string, whatever the provider uses). */
  id: string
  email: string | null
  /** True only when the provider says it verified the email. Never link accounts by an unverified email. */
  emailVerified: boolean
  name: string | null
  nickname: string | null
  avatar: string | null
  token: OAuthToken
  /** The local path given to `redirect(ctx, { returnTo })`, back after the callback. */
  returnTo?: string
  /** The provider's raw profile (and ID token claims). */
  raw: Record<string, unknown>
}

/** One provider's settings in `config/oauth.ts`. Providers read their own extra keys (`tenant`, `baseUrl`…). */
export type ProviderConfig = {
  clientId?: string
  clientSecret?: string
  /** The callback: a path (`/auth/github/callback`, made absolute with `APP_URL`) or an absolute URL. */
  redirect?: string
  /** Replaces the provider's default scopes. */
  scopes?: string[]
  [key: string]: unknown
}

/** Where a provider lives. Built from its config, so a tenant, a version or a self-hosted base URL can change them. */
export type Endpoints = {
  authorize: string
  token: string
  /** The profile (or OpenID Connect userinfo) endpoint. */
  user?: string
  /** OpenID Connect: the ID token's signing keys and issuer. */
  jwks?: string
  issuer?: string | ((iss: string, claims: Record<string, unknown>) => boolean)
}

/** What a provider's `profile()` receives. */
export type ProfileInput = {
  token: OAuthToken
  /** The verified ID token claims (OpenID Connect providers, when the token endpoint returned an ID token). */
  claims?: Record<string, unknown>
  config: ProviderConfig
  endpoints: Endpoints
  /** The callback's other fields (Apple posts the user's name in `user`, on the first sign-in only). */
  callback: Record<string, unknown>
  /** GET JSON with the access token (`Authorization: Bearer`); throws `oauth.profile` on an error status. */
  get: <T = Record<string, unknown>>(url: string, headers?: Record<string, string>) => Promise<T>
}

export type Profile = Pick<OAuthUser, 'id' | 'email' | 'emailVerified' | 'name' | 'nickname' | 'avatar' | 'raw'>

/** A provider, as data: `defineProvider({...})`. The nine built-in ones are written this way. */
export type ProviderDefinition = {
  endpoints: (config: ProviderConfig) => Endpoints
  scopes: string[]
  /** How scopes are joined in the authorize URL (default a space). */
  scopeSeparator?: string
  /** Send a PKCE challenge (S256). Default true. */
  pkce?: boolean
  /** Send a nonce and require it in the ID token. Default: true when `endpoints().jwks` is set. */
  nonce?: boolean
  /** How the client authenticates at the token endpoint: form fields (default) or HTTP Basic. */
  tokenAuth?: 'body' | 'basic'
  /** `form_post`: the provider POSTs the callback (Apple). The state cookie is then `SameSite=None; Secure`. */
  responseMode?: 'query' | 'form_post'
  /** Extra authorize URL parameters. */
  authorizeParams?: (config: ProviderConfig) => Record<string, string>
  /** The client secret to send, when it is not `config.clientSecret` (Apple signs one). */
  clientSecret?: (config: ProviderConfig) => Promise<string>
  profile: (input: ProfileInput) => Promise<Profile>
}

/** `config/oauth.ts`. */
export type OAuthConfig = {
  providers?: Record<string, ProviderConfig>
  /** How long a sign-in may take between the redirect and the callback (default `10m`). */
  stateTtl?: string | number
}

export const defineProvider = (definition: ProviderDefinition): ProviderDefinition => definition
