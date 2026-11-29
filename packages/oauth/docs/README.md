# @cslug/oauth

## The flow

1. `driver.redirect(ctx, { returnTo? })` makes a random `state`, a PKCE verifier (S256) and, for OpenID Connect
   providers, a `nonce`. They go, with `returnTo` and the time, into a cookie encrypted with `APP_KEY`
   (`cslug_oauth_<provider>`, HttpOnly, `Path` = the callback path, 10 minutes by default). The user is sent to
   the provider's authorize URL.
2. The provider sends the user back to the callback (`GET`, or `POST` for Apple's `form_post`).
   `driver.user(ctx)` deletes the cookie (single use), handles an `error` answer (`oauth.denied`,
   `oauth.provider_error`), compares the `state` in constant time (`oauth.state`), and exchanges the code with the
   verifier and the client secret (`oauth.exchange`).
3. When the token endpoint returns an ID token and the provider has a JWKS (Google, Microsoft, Apple), the token
   is verified: RS256 or ES256 signature with the provider's current keys (cached for an hour, fetched again for
   an unknown `kid`), `iss`, `aud` (the client id), `exp` and `nbf` (60 seconds of skew), `nonce`.
4. The provider's `profile()` builds the `OAuthUser` from the claims or its profile endpoint.

Why a cookie and not the session: it works without the session middleware (API apps), and Apple's callback is a
cross-site `POST`, which only carries a `SameSite=None; Secure` cookie. That cookie is used for `form_post`
providers only; the others get `SameSite=Lax`. A `Secure` cookie needs HTTPS: use `cslug dev:cert` (guide 21) to
test Sign in with Apple locally.

Errors the user can cause are `OAuthError`s (`HttpError`): 400 (`oauth.denied`, `oauth.state`, `oauth.no_code`,
`oauth.id_token`, an `invalid_grant` code) or 502 (the provider is down or answers an error). A missing
`clientId`, `APP_URL` or a `returnTo` that is not a local path are configuration errors (500).

## Accounts and login

`SocialLogin.login(ctx, person, { create, linkByEmail })`, with @cslug/auth and @cslug/database:

1. someone is signed in → the account is linked to them (`linked`);
2. `cslug_social_accounts` has `(provider, providerId)` → that user (a row whose user was deleted is dropped);
3. `linkByEmail: 'verified'` (default, `oauth.linkByEmail`), `emailVerified` and a user with that email (lower-cased,
   `auth.fields.email`) → linked to that user;
4. `create(person)` → the new user, linked; without `create`, 403 `oauth.no_account`.

Steps 2 to 4 run in one transaction. The login is `auth.beginLogin(user)` (two-factor applies), and
`SocialLoginSucceeded` is emitted when the user is signed in. `SocialAccounts.link()` refreshes the email and the
tokens of an existing link (keeping the refresh token when none is sent) and refuses a provider account linked to
another user (`oauth.account_taken`) or a second account of one provider (`oauth.provider_linked`, the table is
unique on `(user_id, provider)` too). Tokens are encrypted with `Encrypter` (`APP_KEY`); `storeTokens: false` keeps
none. `@cslug/security` records the three events in the audit log.

## Verified emails

`emailVerified` is true only when the provider says so:

| Provider | Source |
|---|---|
| github | `GET /user/emails`: the primary address and its `verified` flag (needs `user:email`; without it the public email, unverified) |
| google, linkedin | `email_verified` |
| apple | `email_verified` (also true for relay addresses) |
| microsoft | `xms_edov` only (Microsoft does not verify `email`; add that optional claim in Entra) |
| gitlab | the account is confirmed (`confirmed_at`) |
| discord | `verified` |
| facebook | never (Facebook does not say) |
| x | `confirmed_email`, with the `users.email` scope |

Never link an account to an existing user by an unverified email: anyone can create a provider account with
someone else's address.

## Providers as data

A provider is a `ProviderDefinition`: `endpoints(config)` (authorize, token, user, jwks, issuer), `scopes`,
`scopeSeparator`, `pkce` (default true), `nonce`, `tokenAuth` (`body` or `basic`), `responseMode`,
`authorizeParams`, `clientSecret` (Apple signs one) and `profile(input)`. Its config is the provider's entry in
`config/oauth.ts`, so `baseUrl` (GitHub Enterprise, self-managed GitLab), `tenant` (Microsoft) or `version`
(Facebook) change the endpoints. `oauth.extend(name, defineProvider({...}))` adds or replaces one.

## Testing

`fakes: ['oauth']` swaps `OAuth` for `OAuthFake`: `t.oauth.as('github', { id, email })`, `t.oauth.deny('github')`,
`assertRedirected(provider)`, `assertNotRedirected()`. `redirect()` goes straight to the configured callback path
with `?code=fake&state=fake`; `user()` returns the faked person (email verified unless given as `null`).
