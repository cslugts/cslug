# @cslug/oauth

Social login: sign in with GitHub, Google, Apple, Microsoft, GitLab, Discord, Facebook, LinkedIn or X, or any
OAuth 2 / OpenID Connect provider added with `defineProvider()`. `oauth.driver('github').redirect(ctx)` sends the
user to the provider; in the callback, `await oauth.driver('github').user(ctx)` returns who signed in. PKCE, a
single-use encrypted state cookie and verified ID tokens are built in; no third-party dependency. With
@cslug/auth and @cslug/database, `SocialLogin` finds or creates the user, links the provider account
(`cslug_social_accounts`, tokens encrypted) and signs them in, two-factor included.
`cslug add oauth` installs it, adds `OAuthProvider` and writes `config/oauth.ts`.

Part of [cslug](https://github.com/cslugts/cslug). Docs: [docs/README.md](docs/README.md), [docs/api.md](docs/api.md),
[guide 28](../../guides/28-social-login.md).
