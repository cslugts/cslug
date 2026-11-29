import { Event } from '@cslug/core'

/** A provider account was linked to a user (first sign-in, a verified email match, or from their settings). */
export class SocialAccountLinked extends Event<{ userId: string; provider: string; providerId: string }>(
  'oauth.account_linked',
) {}

/** A provider account was unlinked from a user. */
export class SocialAccountUnlinked extends Event<{ userId: string; provider: string }>('oauth.account_unlinked') {}

/** A user signed in with a provider (`created`: the account was made by this sign-in). */
export class SocialLoginSucceeded extends Event<{ userId: string; provider: string; created: boolean }>(
  'oauth.login_succeeded',
) {}
