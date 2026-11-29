# @cslug/oauth: API

```ts
import { OAuth, OAuthProvider, OAuthDriver, OAuthError, OAuthFake, installOAuthFake, defineProvider, PROVIDERS,
  github, google, apple, microsoft, gitlab, discord, facebook, linkedin, x, verifyIdToken, decodeJwt, signEs256,
  importEs256Key, clearJwksCache, isLocalPath, type OAuthUser, type OAuthToken, type OAuthConfig,
  type ProviderConfig, type ProviderDefinition, type Endpoints, type Profile, type ProfileInput } from '@cslug/oauth'
```

| | |
|---|---|
| `OAuthProvider` | Binds `OAuth` |
| `OAuth` | `driver(name)`, `extend(name, definition)`, `configured` (names with a `clientId`) |
| `OAuthDriver` | `redirect(ctx, { returnTo? })` → `Redirect`; `user(ctx)` → `OAuthUser`; `userFromToken(accessToken)`; `userFromIdToken(idToken, { nonce? })`; `scopes(list, { replace? })` and `with(params)` return a copy; `authorizeUrl({ returnTo? })` → `{ url, state }`; `redirectUri()`; `endpoints` |
| `OAuthUser` | `{ provider, id, email, emailVerified, name, nickname, avatar, token, returnTo?, raw }` |
| `OAuthToken` | `{ accessToken, refreshToken?, expiresAt?, scopes, idToken? }` |
| `OAuthConfig` | `{ providers: Record<name, ProviderConfig>, stateTtl? }` (default `10m`) |
| `ProviderConfig` | `{ clientId, clientSecret?, redirect?, scopes?, …provider options }`; `redirect` defaults to `/auth/<name>/callback`, made absolute with `APP_URL` |
| `defineProvider(definition)` | A provider (see docs/README.md) |
| `PROVIDERS` | The built-in definitions by name |
| `OAuthError` | `HttpError` with code `oauth.*`, status 400 or 502 |
| `verifyIdToken(token, { jwks, issuer, audience, nonce?, now?, skew? })` | Verified claims |
| `signEs256(claims, key, kid?)`, `importEs256Key(pem)`, `decodeJwt(token)` | JWT helpers |
| `OAuthFake`, `installOAuthFake(app)` | `fakes: ['oauth']`: `as(provider, user)`, `deny(provider)`, `redirects`, `assertRedirected(provider)`, `assertNotRedirected()` |

Errors: `oauth.denied`, `oauth.provider_error`, `oauth.state`, `oauth.no_code`, `oauth.exchange`, `oauth.profile`,
`oauth.id_token`, `oauth.jwks` (`OAuthError`); `oauth.not_configured`, `oauth.no_app_url`, `oauth.return_to`,
`oauth.unknown_provider`, `oauth.unsupported` (`CslugError`).
