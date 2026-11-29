# @cslug/oauth: API

```ts
import { OAuth, OAuthProvider, OAuthDriver, OAuthError, OAuthFake, installOAuthFake, defineProvider, PROVIDERS,
  github, google, apple, microsoft, gitlab, discord, facebook, linkedin, x, verifyIdToken, decodeJwt, signEs256,
  importEs256Key, clearJwksCache, isLocalPath, SocialLogin, SocialAccounts, SocialAccountLinked, SocialAccountUnlinked,
  SocialLoginSucceeded, OAUTH_MIGRATIONS, type SocialAccount, type SocialLoginOptions, type SocialLoginResult,
  type SocialUser, type AccountStore, type OAuthUser, type OAuthToken, type OAuthConfig,
  type ProviderConfig, type ProviderDefinition, type Endpoints, type Profile, type ProfileInput } from '@cslug/oauth'
```

| | |
|---|---|
| `OAuthProvider` | Binds `OAuth`, `SocialAccounts`, `SocialLogin`; with @cslug/database, the `cslug_social_accounts` migration |
| `SocialLogin` | `login(ctx, person, { create?, linkByEmail? })` → `{ status: 'logged-in' \| 'two-factor' \| 'linked', user, created }`; `link(ctx, person)` (the signed-in user); `accounts` |
| `SocialAccounts` | `find(provider, providerId)`, `forUser(userId)`, `link(userId, person)` (true when new), `unlink(userId, provider)`, `token(userId, provider)` (decrypted) |
| `SocialAccount` | `{ id, userId, provider, providerId, email, expiresAt, scopes, createdAt, updatedAt }` (never the tokens) |
| `SocialAccountLinked`, `SocialAccountUnlinked`, `SocialLoginSucceeded` | Events `oauth.account_linked`, `oauth.account_unlinked`, `oauth.login_succeeded` |
| `OAuth` | `driver(name)`, `extend(name, definition)`, `configured` (names with a `clientId`) |
| `OAuthDriver` | `redirect(ctx, { returnTo? })` → `Redirect`; `user(ctx)` → `OAuthUser`; `userFromToken(accessToken)`; `userFromIdToken(idToken, { nonce? })`; `scopes(list, { replace? })` and `with(params)` return a copy; `authorizeUrl({ returnTo? })` → `{ url, state }`; `redirectUri()`; `endpoints` |
| `OAuthUser` | `{ provider, id, email, emailVerified, name, nickname, avatar, token, returnTo?, raw }` |
| `OAuthToken` | `{ accessToken, refreshToken?, expiresAt?, scopes, idToken? }` |
| `OAuthConfig` | `{ providers: Record<name, ProviderConfig>, stateTtl?, linkByEmail?, storeTokens? }` (`10m`, `'verified'`, `true`) |
| `ProviderConfig` | `{ clientId, clientSecret?, redirect?, scopes?, …provider options }`; `redirect` defaults to `/auth/<name>/callback`, made absolute with `APP_URL` |
| `defineProvider(definition)` | A provider (see docs/README.md) |
| `PROVIDERS` | The built-in definitions by name |
| `OAuthError` | `HttpError` with code `oauth.*`, status 400 or 502 |
| `verifyIdToken(token, { jwks, issuer, audience, nonce?, now?, skew? })` | Verified claims |
| `signEs256(claims, key, kid?)`, `importEs256Key(pem)`, `decodeJwt(token)` | JWT helpers |
| `OAuthFake`, `installOAuthFake(app)` | `fakes: ['oauth']`: `as(provider, user)`, `deny(provider)`, `redirects`, `assertRedirected(provider)`, `assertNotRedirected()` |

Errors: `oauth.denied`, `oauth.provider_error`, `oauth.state`, `oauth.no_code`, `oauth.exchange`, `oauth.profile`,
`oauth.id_token`, `oauth.jwks`, `oauth.no_account` (403), `oauth.not_signed_in` (401) (`OAuthError`);
`oauth.account_taken`, `oauth.provider_linked` (`ConflictError`, 409); `oauth.no_database`, `oauth.no_auth`, `oauth.not_configured`, `oauth.no_app_url`, `oauth.return_to`,
`oauth.unknown_provider`, `oauth.unsupported` (`CslugError`).
