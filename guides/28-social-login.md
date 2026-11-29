# Social login

`@cslug/oauth` lets people sign in with GitHub, Google, Apple, Microsoft, GitLab, Discord, Facebook, LinkedIn or X.
You send the user to the provider; the provider sends them back to your callback with a code; the package checks
that answer, exchanges the code and gives you who signed in. `SocialLogin` then finds or creates the user, links
the provider account to them and signs them in through `@cslug/auth`.

## Setup

```bash
cslug add oauth         # bun add @cslug/oauth; OAuthProvider in bootstrap/providers.ts; config/oauth.ts
cslug migrate           # cslug_social_accounts: which provider account belongs to which user
```

```ts
// config/oauth.ts
import { defineConfig } from '@cslug/core'

export default defineConfig({
  providers: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
      redirect: '/auth/github/callback', // made absolute with APP_URL
    },
  },
  linkByEmail: 'verified', // link a sign-in to the user with the same verified email (false: never)
  storeTokens: true,       // keep the provider's tokens (encrypted) in cslug_social_accounts
})
```

It needs `APP_URL` (the callback URL sent to the provider is absolute) and `APP_KEY` (the sign-in state is
encrypted with it).

### Register a GitHub app

1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Homepage URL: your `APP_URL`. Authorization callback URL: `APP_URL` + `/auth/github/callback`, for example
   `http://localhost:3000/auth/github/callback`.
3. Copy the client id, generate a client secret, and put both in `.env`:

```bash
GITHUB_CLIENT_ID=Iv1.0123456789abcdef
GITHUB_CLIENT_SECRET=…
```

Use one app per environment: the callback URL must match exactly.

## Routes and controller

Two routes per provider: one that sends the user away, one they come back to. They are not in the `guest()`
group: a signed-in user who goes through them links the provider to their account (below).

```ts
// routes/web.ts
import { defineRoutes } from '@cslug/http'
import { SocialController } from '#app/controllers/auth/social-controller'

export default defineRoutes((r) => {
  r.get('/auth/:provider', [SocialController, 'redirect']).name('social.redirect')
  r.get('/auth/:provider/callback', [SocialController, 'callback']).name('social.callback')
})
```

```ts
// app/controllers/auth/social-controller.ts
import { inject, NotFoundError } from '@cslug/core'
import { type HttpContext, redirect, route } from '@cslug/http'
import { OAuth, SocialLogin } from '@cslug/oauth'
import { UserRepository } from '#app/repositories/user-repository'

@inject(OAuth, SocialLogin, UserRepository)
export class SocialController {
  constructor(
    private readonly oauth: OAuth,
    private readonly social: SocialLogin,
    private readonly users: UserRepository,
  ) {}

  async redirect(ctx: HttpContext) {
    if (!this.oauth.configured.includes(ctx.params.provider as string)) throw new NotFoundError('provider')
    return this.oauth.driver(ctx.params.provider as string).redirect(ctx)
  }

  async callback(ctx: HttpContext) {
    const person = await this.oauth.driver(ctx.params.provider as string).user(ctx)
    const { status } = await this.social.login(ctx, person, {
      // nobody matches: a new account (without a password)
      create: (p) => this.users.create({ email: p.email ?? '', name: p.name ?? p.nickname ?? 'New user', passwordHash: null }),
    })
    if (status === 'two-factor') return redirect().to(route('two-factor'))
    if (status === 'linked') return redirect().to(person.returnTo ?? route('home')).with('success', 'Account connected')
    return redirect().intended(route('home'))
  }
}
```

`SocialLogin.login()` decides who this is, in order:

1. **Someone is signed in**: the provider account is linked to them (status `linked`, see "Linking from settings").
2. **The provider account is linked already**: its user signs in. Emails can change; the link stays.
3. **The provider verified the email and a user has it**: the account is linked to that user, who signs in. An
   unverified email never matches: anyone can open a provider account with your address. `linkByEmail: false`
   (in `config/oauth.ts` or the call) turns this off.
4. **Otherwise** `create(person)` makes the user, and the account is linked. Without `create`, the sign-in is a 403
   `oauth.no_account` (an app where accounts are invited, not opened).

The sign-in is `auth.beginLogin()`, the same step as after a password: with two-factor authentication on, the user
still enters their code (status `two-factor`). The result is `{ status, user, created }`.

On the login page, a link starts the sign-in:

```vue
<a :href="route('social.redirect', { provider: 'github' })">Sign in with GitHub</a>
```

### Linking from settings

A signed-in user can connect more providers: the same two routes, reached while signed in, link the account
instead of signing in (status `linked`; send them back to their settings). `SocialAccounts` lists and removes the
links:

```ts
import { resolve } from '@cslug/core'
import { SocialAccounts } from '@cslug/oauth'

const socialAccounts = resolve(SocialAccounts)
const accounts = await socialAccounts.forUser(String(user.id))  // [{ provider, providerId, email, … }], no tokens
await socialAccounts.unlink(String(user.id), 'github')           // "Disconnect GitHub"
const token = await socialAccounts.token(String(user.id), 'github') // to call GitHub's API for this user
```

A provider account linked to someone else is a 409 `oauth.account_taken`; a second account of the same provider
for one user is a 409 `oauth.provider_linked`. Before letting someone unlink their last provider, check they have a
password (or another provider): otherwise they cannot sign in any more.

Tokens are stored encrypted with `APP_KEY`. A refresh token is kept when a later sign-in does not send a new one.
`storeTokens: false` in `config/oauth.ts` stores none.

### Users without a password

Someone who signed up with GitHub has no password. Make the column nullable:

```sql
-- database/migrations/20261201_120000_password_optional.sql
-- up
alter table users alter column password_hash drop not null;
-- down
alter table users alter column password_hash set not null;
```

```ts
// app/tables/user-table.ts
import { id, type Row, table, text, timestamp, timestamps } from '@cslug/database'

export const users = table('users', {
  id: id(),
  name: text(),
  email: text().unique(),
  passwordHash: text().nullable(), // was text()
  emailVerifiedAt: timestamp().nullable(),
  ...timestamps(),
})

export type User = Row<typeof users>
```

`auth.attempt()` refuses an account without a password hash, with the same timing as a wrong password. Offer a
"set a password" page (a magic link, or the password reset flow) for people who want one.

### What `user()` returns

```ts
{
  provider: 'github',
  id: '583231',               // the provider's stable id: store this to recognise the person next time
  email: 'ada@example.com',
  emailVerified: true,
  name: 'Ada Lovelace',
  nickname: 'ada',
  avatar: 'https://avatars.githubusercontent.com/u/583231',
  token: { accessToken: 'gho_…', refreshToken: undefined, expiresAt: undefined, scopes: ['read:user', 'user:email'] },
  returnTo: '/settings',      // when redirect() was given one
  raw: { … },                 // the provider's profile
}
```

Emails change and can be reused, so remember people by `provider` + `id`, not by email.

### Scopes, parameters and the page to go back to

```ts
import { OAuth } from '@cslug/oauth'

oauth.driver('github').scopes(['repo']).redirect(ctx)                    // asked on top of the defaults
oauth.driver('google').scopes(['openid', 'email'], { replace: true }).redirect(ctx)
oauth.driver('google').with({ prompt: 'select_account', login_hint: email }).redirect(ctx)
oauth.driver('github').redirect(ctx, { returnTo: '/settings/accounts' }) // back in social.returnTo
```

`returnTo` must be a path on your site; anything else is refused.

### When it fails

`user()` throws an `OAuthError` (an `HttpError`): 400 when the user cancelled (`oauth.denied`), the sign-in
expired or was started in another browser (`oauth.state`), or the code was already used (a reloaded callback); 502
when the provider is down. To send the user back to the login page instead of an error page:

```ts
import { OAuthError } from '@cslug/oauth'
import { redirect, route } from '@cslug/http'

try {
  social = await this.oauth.driver(provider).user(ctx)
} catch (error) {
  if (error instanceof OAuthError) return redirect().to(route('login')).with('error', error.message)
  throw error
}
```

## Providers

| Name | Register at | Options | Notes |
|---|---|---|---|
| `github` | GitHub → Developer settings → OAuth Apps | `baseUrl` (GitHub Enterprise Server) | Email from `/user/emails` (primary, verified) |
| `google` | Google Cloud console → APIs & Services → Credentials | | OpenID Connect; ID token verified |
| `apple` | Apple Developer → Identifiers → Services IDs, and a Sign in with Apple key | `teamId`, `keyId`, `privateKey` (the `.p8` file's content) | `clientId` is the Services ID; the callback is a POST (below) |
| `microsoft` | Microsoft Entra admin center → App registrations | `tenant` (`common`, `organizations`, `consumers` or a tenant id) | OpenID Connect; email verified only with the `xms_edov` claim |
| `gitlab` | GitLab → Preferences → Applications | `baseUrl` (self-managed) | |
| `discord` | Discord Developer Portal → Applications → OAuth2 | | |
| `facebook` | Meta for Developers → Apps → Facebook Login | `version` (default `v21.0`) | Emails are never marked verified |
| `linkedin` | LinkedIn Developers → Products: "Sign In with LinkedIn using OpenID Connect" | | |
| `x` | X Developer Portal → User authentication settings (Web App, confidential client) | | No email unless the app may ask for `users.email` |

Every provider takes `clientId`, `clientSecret`, `redirect` and `scopes` (to replace the defaults).

`emailVerified` follows what each provider says (package docs: "Verified emails"). Link accounts only on a
verified email.

### Sign in with Apple

Apple posts the callback (`response_mode=form_post`), so add a POST route, keep it out of CSRF checks (the
request comes from Apple's page), and serve the app over HTTPS: the state cookie must be `SameSite=None; Secure`
to come with a cross-site POST. In development, `cslug dev:cert` gives you HTTPS (guide 21).

```ts
// routes/web.ts
import { defineRoutes } from '@cslug/http'
import { SocialController } from '#app/controllers/auth/social-controller'

export default defineRoutes((r) => {
  r.post('/auth/apple/callback', [SocialController, 'callback']).name('social.apple')
})
```

```ts
// config/http.ts
import { defineConfig } from '@cslug/core'

export default defineConfig({
  csrf: { except: ['/auth/apple/callback'] },
})
```

The client secret is a JWT that the package signs from your `.p8` key (it is cached for under an hour). Apple sends
the user's name only the first time they sign in: save it then.

### A provider of your own

```ts
import { currentApp } from '@cslug/core'
import { defineProvider, OAuth } from '@cslug/oauth'

currentApp()
  .resolve(OAuth)
  .extend(
    'acme',
    defineProvider({
      endpoints: (config) => ({
        authorize: `${config.baseUrl}/oauth/authorize`,
        token: `${config.baseUrl}/oauth/token`,
        user: `${config.baseUrl}/api/me`,
      }),
      scopes: ['profile', 'email'],
      async profile({ get, endpoints }) {
        const me = await get(endpoints.user as string)
        return {
          id: String(me.id),
          email: (me.email as string) ?? null,
          emailVerified: me.email_verified === true,
          name: (me.name as string) ?? null,
          nickname: null,
          avatar: null,
          raw: me,
        }
      },
    }),
  )
```

Its config goes in `config/oauth.ts` under `providers.acme` like the others. For an OpenID Connect provider, add
`jwks` and `issuer` to `endpoints`: the ID token is then verified and its claims are passed to `profile()`.

## Mobile apps and one-tap sign-in

When the sign-in happened elsewhere (a native app, Google One Tap), send the token to your API:

```ts
import { OAuth } from '@cslug/oauth'

const fromAccessToken = await oauth.driver('github').userFromToken(accessToken)
const fromIdToken = await oauth.driver('apple').userFromIdToken(idToken, { nonce }) // verified like in the callback
```

## Testing

```ts
import { test } from 'bun:test'
import { testApp } from '@cslug/testing'

const t = testApp({ fakes: ['oauth'] })

test('signing in with GitHub creates the account', async () => {
  t.oauth.as('github', { id: '42', email: 'ada@example.com', name: 'Ada' })
  await t.get('/auth/github').assertRedirect('/auth/github/callback?code=fake&state=fake')
  await t.get('/auth/github/callback').assertRedirect('/')
})
```

No provider is called: `redirect()` goes straight to your callback route and `user()` returns the person given to
`as()` (email verified unless it is `null`). `deny('github')` makes the next sign-in a cancelled one;
`assertRedirected('github')` and `assertNotRedirected()` check the redirect.

## Security

- **State**: random, single use, encrypted in a cookie scoped to the callback path, 10 minutes (`stateTtl`). A
  callback without it, or with another state, is refused: this stops login CSRF.
- **PKCE** (S256) on every provider that supports it, so a stolen code is useless.
- **ID tokens** are verified: signature against the provider's published keys, issuer, audience, expiry, nonce.
- **Verified emails only** for matching an existing account.
- **Two-factor authentication** applies to social sign-ins too (`beginLogin()`).
- **Tokens** are encrypted at rest; links, unlinks and sign-ins are events, recorded in the audit log when
  `@cslug/security` is installed.

## Reference

```ts
import { OAuth, OAuthProvider, OAuthDriver, OAuthError, OAuthFake, SocialLogin, SocialAccounts, SocialAccountLinked,
  SocialAccountUnlinked, SocialLoginSucceeded, defineProvider, verifyIdToken, type OAuthUser, type OAuthToken,
  type OAuthConfig, type ProviderConfig, type ProviderDefinition, type SocialAccount } from '@cslug/oauth'
```

| | |
|---|---|
| `OAuthProvider` | Binds `OAuth` from `config/oauth.ts` |
| `OAuth` | `driver(name)`, `extend(name, definition)`, `configured` |
| `OAuthDriver` | `redirect(ctx, { returnTo })`, `user(ctx)`, `userFromToken(token)`, `userFromIdToken(token, { nonce })`, `scopes()`, `with()` |
| `OAuthUser` | `{ provider, id, email, emailVerified, name, nickname, avatar, token, returnTo, raw }` |
| `OAuthError` | `oauth.denied`, `oauth.state`, `oauth.exchange`, `oauth.id_token`… (400 or 502) |
| `SocialLogin` | `login(ctx, person, { create, linkByEmail })` → `{ status, user, created }`; `link(ctx, person)` |
| `SocialAccounts` | `find(provider, id)`, `forUser(userId)`, `link(userId, person)`, `unlink(userId, provider)`, `token(userId, provider)` |
| `SocialAccountLinked`, `SocialAccountUnlinked`, `SocialLoginSucceeded` | Events (in the audit log with `@cslug/security`) |
| `defineProvider()` | A provider of your own |
| `OAuthFake` | `fakes: ['oauth']`: `as()`, `deny()`, `assertRedirected()`, `assertNotRedirected()` |

Package docs: [packages/oauth/docs](../packages/oauth/docs/README.md).
