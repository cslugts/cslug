import { CslugError } from '@cslug/core'
import { importEs256Key, signEs256 } from './jwt'
import { defineProvider, type ProviderConfig, type ProviderDefinition } from './types'

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const bool = (v: unknown) => v === true || v === 'true'
const trim = (url: string) => url.replace(/\/+$/, '')
const opt = (config: ProviderConfig, key: string, fallback: string) => {
  const v = config[key]
  return typeof v === 'string' && v ? v : fallback
}

/** GitHub (and GitHub Enterprise Server with `baseUrl`). The email is the primary one, verified per /user/emails. */
export const github = defineProvider({
  endpoints: (c) => {
    const base = trim(opt(c, 'baseUrl', 'https://github.com'))
    const api = base === 'https://github.com' ? 'https://api.github.com' : `${base}/api/v3`
    return {
      authorize: `${base}/login/oauth/authorize`,
      token: `${base}/login/oauth/access_token`,
      user: `${api}/user`,
    }
  },
  scopes: ['read:user', 'user:email'],
  async profile({ get, endpoints }) {
    const user = await get(endpoints.user as string)
    type Email = { email: string; primary: boolean; verified: boolean }
    // without the user:email scope this answers 404: fall back to the public email, unverified
    const emails = await get<Email[]>(`${endpoints.user}/emails`).catch(() => [] as Email[])
    const primary = emails.find((e) => e.primary) ?? emails.find((e) => e.verified)
    return {
      id: String(user.id),
      email: primary?.email ?? str(user.email),
      emailVerified: primary?.verified ?? false,
      name: str(user.name) ?? str(user.login),
      nickname: str(user.login),
      avatar: str(user.avatar_url),
      raw: { ...user, emails },
    }
  },
})

/** The profile of an OpenID Connect provider: the verified ID token, else userinfo. */
const oidcProfile =
  (
    verified: (claims: Record<string, unknown>) => boolean = (c) => bool(c.email_verified),
  ): ProviderDefinition['profile'] =>
  async ({ claims, get, endpoints }) => {
    const c = claims ?? (endpoints.user ? await get(endpoints.user) : undefined)
    if (!c) throw new CslugError('oauth.profile', 'No ID token and no userinfo endpoint')
    return {
      id: String(c.sub),
      email: str(c.email),
      emailVerified: verified(c),
      name: str(c.name) ?? ([str(c.given_name), str(c.family_name)].filter(Boolean).join(' ') || null),
      nickname: str(c.preferred_username) ?? str(c.nickname),
      avatar: str(c.picture),
      raw: c,
    }
  }

/** Google: OpenID Connect; the email and `email_verified` come from the verified ID token. */
export const google = defineProvider({
  endpoints: () => ({
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    user: 'https://openidconnect.googleapis.com/v1/userinfo',
    jwks: 'https://www.googleapis.com/oauth2/v3/certs',
    issuer: (iss) => iss === 'https://accounts.google.com' || iss === 'accounts.google.com',
  }),
  scopes: ['openid', 'email', 'profile'],
  profile: oidcProfile(),
})

const APPLE = 'https://appleid.apple.com'
const appleSecrets = new Map<string, { secret: string; until: number }>()

/**
 * Sign in with Apple: the callback is a POST (`form_post`), the client secret is a JWT signed with the `.p8` key
 * (`teamId`, `keyId`, `privateKey`), and the name comes only on the first sign-in, in the callback's `user` field.
 */
export const apple = defineProvider({
  endpoints: () => ({
    authorize: `${APPLE}/auth/authorize`,
    token: `${APPLE}/auth/token`,
    jwks: `${APPLE}/auth/keys`,
    issuer: APPLE,
  }),
  scopes: ['name', 'email'],
  responseMode: 'form_post',
  pkce: false,
  async clientSecret(c) {
    const { clientId, teamId, keyId, privateKey } = c as Record<string, string | undefined>
    if (!teamId || !keyId || !privateKey)
      throw new CslugError(
        'oauth.not_configured',
        'Sign in with Apple needs teamId, keyId and privateKey (the .p8 key)',
      )
    const cacheKey = `${clientId}:${teamId}:${keyId}`
    const cached = appleSecrets.get(cacheKey)
    if (cached && cached.until > Date.now()) return cached.secret
    const now = Math.floor(Date.now() / 1000)
    const secret = await signEs256(
      { iss: teamId, iat: now, exp: now + 3600, aud: APPLE, sub: clientId },
      await importEs256Key(privateKey),
      keyId,
    )
    appleSecrets.set(cacheKey, { secret, until: Date.now() + 50 * 60_000 })
    return secret
  },
  async profile({ claims, callback }) {
    if (!claims) throw new CslugError('oauth.profile', 'Apple sent no ID token')
    let user: { name?: { firstName?: string; lastName?: string } } = {}
    try {
      user = typeof callback.user === 'string' ? JSON.parse(callback.user) : {}
    } catch {}
    const name = [user.name?.firstName, user.name?.lastName].filter(Boolean).join(' ') || null
    return {
      id: String(claims.sub),
      email: str(claims.email),
      emailVerified: bool(claims.email_verified),
      name,
      nickname: null,
      avatar: null,
      raw: { ...claims, ...(name ? { user } : {}) },
    }
  },
})

/**
 * Microsoft (Entra ID, personal accounts with `tenant: 'consumers'`). `tenant` defaults to `common`. Microsoft
 * does not verify the `email` claim, so it counts as verified only with `xms_edov` (add that optional claim).
 */
export const microsoft = defineProvider({
  endpoints: (c) => {
    const tenant = opt(c, 'tenant', 'common')
    const base = `https://login.microsoftonline.com/${tenant}`
    const multi = ['common', 'organizations', 'consumers'].includes(tenant)
    return {
      authorize: `${base}/oauth2/v2.0/authorize`,
      token: `${base}/oauth2/v2.0/token`,
      user: 'https://graph.microsoft.com/oidc/userinfo',
      jwks: `${base}/discovery/v2.0/keys`,
      // a multi-tenant app accepts any tenant's issuer, but it must match the token's own tid
      issuer: (iss, claims) =>
        iss === `https://login.microsoftonline.com/${String(claims.tid)}/v2.0` && (multi || claims.tid === tenant),
    }
  },
  scopes: ['openid', 'email', 'profile'],
  profile: oidcProfile((c) => bool(c.xms_edov)),
})

/** GitLab (and self-managed GitLab with `baseUrl`). The email counts as verified when the account is confirmed. */
export const gitlab = defineProvider({
  endpoints: (c) => {
    const base = trim(opt(c, 'baseUrl', 'https://gitlab.com'))
    return { authorize: `${base}/oauth/authorize`, token: `${base}/oauth/token`, user: `${base}/api/v4/user` }
  },
  scopes: ['read_user'],
  async profile({ get, endpoints }) {
    const u = await get(endpoints.user as string)
    const email = str(u.email)
    return {
      id: String(u.id),
      email,
      emailVerified: email !== null && Boolean(u.confirmed_at),
      name: str(u.name),
      nickname: str(u.username),
      avatar: str(u.avatar_url),
      raw: u,
    }
  },
})

/** Discord, with its `verified` flag on the email. */
export const discord = defineProvider({
  endpoints: () => ({
    authorize: 'https://discord.com/oauth2/authorize',
    token: 'https://discord.com/api/oauth2/token',
    user: 'https://discord.com/api/users/@me',
  }),
  scopes: ['identify', 'email'],
  async profile({ get, endpoints }) {
    const u = await get(endpoints.user as string)
    const avatar = str(u.avatar)
    return {
      id: String(u.id),
      email: str(u.email),
      emailVerified: bool(u.verified),
      name: str(u.global_name) ?? str(u.username),
      nickname: str(u.username),
      avatar: avatar ? `https://cdn.discordapp.com/avatars/${String(u.id)}/${avatar}.png` : null,
      raw: u,
    }
  },
})

/** Facebook, on a Graph API `version` (default v21.0). Facebook does not say whether the email is verified. */
export const facebook = defineProvider({
  endpoints: (c) => {
    const v = opt(c, 'version', 'v21.0')
    return {
      authorize: `https://www.facebook.com/${v}/dialog/oauth`,
      token: `https://graph.facebook.com/${v}/oauth/access_token`,
      user: `https://graph.facebook.com/${v}/me?fields=id,name,email,picture.type(large)`,
    }
  },
  scopes: ['email', 'public_profile'],
  scopeSeparator: ',',
  async profile({ get, endpoints }) {
    const u = await get(endpoints.user as string)
    const picture = (u.picture as { data?: { url?: string } } | undefined)?.data?.url
    return {
      id: String(u.id),
      email: str(u.email),
      emailVerified: false,
      name: str(u.name),
      nickname: null,
      avatar: str(picture),
      raw: u,
    }
  },
})

/** LinkedIn ("Sign In with LinkedIn using OpenID Connect"), from its userinfo endpoint. */
export const linkedin = defineProvider({
  endpoints: () => ({
    authorize: 'https://www.linkedin.com/oauth/v2/authorization',
    token: 'https://www.linkedin.com/oauth/v2/accessToken',
    user: 'https://api.linkedin.com/v2/userinfo',
  }),
  scopes: ['openid', 'profile', 'email'],
  pkce: false,
  profile: oidcProfile(),
})

/** X (Twitter), OAuth 2 with PKCE. The email comes only with the `users.email` scope, when the app may ask for it. */
export const x = defineProvider({
  endpoints: () => ({
    authorize: 'https://x.com/i/oauth2/authorize',
    token: 'https://api.x.com/2/oauth2/token',
    user: 'https://api.x.com/2/users/me?user.fields=profile_image_url,confirmed_email',
  }),
  scopes: ['users.read', 'tweet.read'],
  tokenAuth: 'basic',
  async profile({ get, endpoints }) {
    const { data } = await get<{ data: Record<string, unknown> }>(endpoints.user as string)
    const email = str(data.confirmed_email)
    return {
      id: String(data.id),
      email,
      emailVerified: email !== null,
      name: str(data.name),
      nickname: str(data.username),
      avatar: str(data.profile_image_url),
      raw: data,
    }
  },
})

/** The built-in providers, by the name used in `config/oauth.ts` and `oauth.driver(name)`. */
export const PROVIDERS: Record<string, ProviderDefinition> = {
  github,
  google,
  apple,
  microsoft,
  gitlab,
  discord,
  facebook,
  linkedin,
  x,
}
