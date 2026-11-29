# Social login

`@cslug/oauth` lets people sign in with GitHub, Google, Apple, Microsoft, GitLab, Discord, Facebook, LinkedIn or X.
You send the user to the provider; the provider sends them back to your callback with a code; the package checks
that answer, exchanges the code and gives you who signed in. What you do with that person (find or create a user,
log them in) is your code.

## Setup

```bash
cslug add oauth         # bun add @cslug/oauth; OAuthProvider in bootstrap/providers.ts; config/oauth.ts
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

Two routes per provider: one that sends the user away, one they come back to. Both are guest routes.

```ts
// routes/web.ts
import { defineRoutes } from '@cslug/http'
import { guest } from '@cslug/auth'
import { SocialController } from '#app/controllers/auth/social-controller'

export default defineRoutes((r) => {
  r.group({ middleware: [guest()] }, (r) => {
    r.get('/auth/:provider', [SocialController, 'redirect']).name('social.redirect')
    r.get('/auth/:provider/callback', [SocialController, 'callback']).name('social.callback')
  })
})
```

```ts
// app/controllers/auth/social-controller.ts
import { inject, NotFoundError } from '@cslug/core'
import { type HttpContext, redirect, route } from '@cslug/http'
import { OAuth } from '@cslug/oauth'
import { UserRepository } from '#app/repositories/user-repository'

@inject(OAuth, UserRepository)
export class SocialController {
  constructor(
    private readonly oauth: OAuth,
    private readonly users: UserRepository,
  ) {}

  async redirect(ctx: HttpContext) {
    if (!this.oauth.configured.includes(ctx.params.provider as string)) throw new NotFoundError('provider')
    return this.oauth.driver(ctx.params.provider as string).redirect(ctx)
  }

  async callback(ctx: HttpContext) {
    const social = await this.oauth.driver(ctx.params.provider as string).user(ctx)
    // only a verified email may match an existing account: anyone can open a provider account with your address
    if (!social.email || !social.emailVerified)
      return redirect().to(route('login')).with('error', 'Your account has no verified email address')
    const user =
      (await this.users.findByEmail(social.email)) ??
      (await this.users.create({ email: social.email, name: social.name ?? social.email, passwordHash: '!' }))
    if ((await ctx.auth.beginLogin(user)) === 'two-factor') return redirect().to(route('two-factor'))
    return redirect().intended(route('home'))
  }
}
```

`beginLogin()` is the same step as after a password: with two-factor authentication on, the user still enters
their code. `passwordHash: '!'` is not a valid hash, so that account cannot sign in with a password until the user
sets one.

On the login page, a link starts the sign-in:

```vue
<a :href="route('social.redirect', { provider: 'github' })">Sign in with GitHub</a>
```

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

## Reference

```ts
import { OAuth, OAuthProvider, OAuthDriver, OAuthError, OAuthFake, defineProvider, verifyIdToken,
  type OAuthUser, type OAuthToken, type OAuthConfig, type ProviderConfig, type ProviderDefinition } from '@cslug/oauth'
```

| | |
|---|---|
| `OAuthProvider` | Binds `OAuth` from `config/oauth.ts` |
| `OAuth` | `driver(name)`, `extend(name, definition)`, `configured` |
| `OAuthDriver` | `redirect(ctx, { returnTo })`, `user(ctx)`, `userFromToken(token)`, `userFromIdToken(token, { nonce })`, `scopes()`, `with()` |
| `OAuthUser` | `{ provider, id, email, emailVerified, name, nickname, avatar, token, returnTo, raw }` |
| `OAuthError` | `oauth.denied`, `oauth.state`, `oauth.exchange`, `oauth.id_token`… (400 or 502) |
| `defineProvider()` | A provider of your own |
| `OAuthFake` | `fakes: ['oauth']`: `as()`, `deny()`, `assertRedirected()`, `assertNotRedirected()` |

Package docs: [packages/oauth/docs](../packages/oauth/docs/README.md).
