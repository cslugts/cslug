/**
 * @cslug/oauth: social login. Sign in with GitHub, Google, Apple, Microsoft, GitLab, Discord, Facebook, LinkedIn and
 * X (OAuth 2 with PKCE, OpenID Connect ID tokens verified), or any provider added with `defineProvider()`.
 */

export { type AccountStore, OAUTH_MIGRATIONS, type SocialAccount, SocialAccounts } from './accounts'
export { isLocalPath, OAuthDriver, OAuthError } from './driver'
export { SocialAccountLinked, SocialAccountUnlinked, SocialLoginSucceeded } from './events'
export { installOAuthFake, OAuthFake } from './fake'
export { clearJwksCache, decodeJwt, importEs256Key, signEs256, verifyIdToken } from './jwt'
export { SocialLogin, type SocialLoginOptions, type SocialLoginResult, type SocialUser } from './login'
export { OAuth } from './oauth'
export { OAuthProvider } from './provider'
export { apple, discord, facebook, github, gitlab, google, linkedin, microsoft, PROVIDERS, x } from './providers'
export {
  defineProvider,
  type Endpoints,
  type OAuthConfig,
  type OAuthToken,
  type OAuthUser,
  type Profile,
  type ProfileInput,
  type ProviderConfig,
  type ProviderDefinition,
} from './types'
