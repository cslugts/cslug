import { type Application, CslugError } from '@cslug/core'
import type { HttpContext } from '@cslug/http'
import type { SocialAccounts } from './accounts'
import { OAuthError } from './errors'
import { SocialLoginSucceeded } from './events'
import type { OAuthUser } from './types'

/** A user as @cslug/auth sees it: an object with an `id`. */
export type SocialUser = { id: unknown; [key: string]: unknown }

/** The part of @cslug/auth's `ctx.auth` used here (typed locally: @cslug/auth is an optional peer). */
type AuthLike = {
  check(): boolean
  readonly id: string | undefined
  userOrNull(): SocialUser | null
  beginLogin(user: SocialUser): Promise<'logged-in' | 'two-factor'>
}
type UserSourceLike = {
  find(id: string): Promise<SocialUser | null | undefined>
  findBy(where: Record<string, unknown>): Promise<SocialUser | null | undefined>
}
type AuthModule = { userSource(app: Application): Promise<UserSourceLike> }
const importOptional = <M>(name: string): Promise<M> => import(name)

export type SocialLoginOptions = {
  /** Make the user when nobody matches. Without it, an unknown person gets 403 `oauth.no_account`. */
  create?: (social: OAuthUser) => SocialUser | Promise<SocialUser>
  /** Link to the user with the same email when the provider verified it (default `oauth.linkByEmail`, `'verified'`). */
  linkByEmail?: 'verified' | false
}

export type SocialLoginResult = {
  /** `two-factor`: ask for the code, as after a password. `linked`: someone was signed in; the account was added. */
  status: 'logged-in' | 'two-factor' | 'linked'
  user: SocialUser
  /** The user was made by `create` in this sign-in. */
  created: boolean
}

/**
 * Sign in with a provider's user, through @cslug/auth and the linked accounts table:
 *
 * 1. someone is signed in: the provider account is linked to them (`linked`);
 * 2. the provider account is linked already: its user signs in;
 * 3. the provider verified the email and a user has it: the account is linked to that user, who signs in;
 * 4. otherwise `create(social)` makes the user, the account is linked, and they sign in.
 *
 * The login is `auth.beginLogin()`, so two-factor authentication still applies.
 */
export class SocialLogin {
  constructor(
    private readonly app: Application,
    readonly accounts: SocialAccounts,
  ) {}

  private auth(ctx: HttpContext): AuthLike {
    const auth = (ctx as unknown as { auth?: AuthLike }).auth
    if (!auth) throw new CslugError('oauth.no_auth', 'SocialLogin needs @cslug/auth (AuthProvider) on this route')
    return auth
  }

  private async users(): Promise<UserSourceLike> {
    const mod = await importOptional<AuthModule>('@cslug/auth').catch(() => undefined)
    if (!mod) throw new CslugError('oauth.no_auth', 'SocialLogin needs @cslug/auth')
    return mod.userSource(this.app)
  }

  async login(ctx: HttpContext, social: OAuthUser, options: SocialLoginOptions = {}): Promise<SocialLoginResult> {
    const auth = this.auth(ctx)
    if (auth.check()) {
      const user = auth.userOrNull() as SocialUser
      await this.accounts.link(String(user.id), social)
      return { status: 'linked', user, created: false }
    }

    const users = await this.users()
    const { user, created } = await this.accounts.transaction(async () => {
      let user: SocialUser | null | undefined
      const account = await this.accounts.find(social.provider, social.id)
      if (account) {
        user = await users.find(account.userId)
        if (!user) await this.accounts.unlink(account.userId, social.provider) // the user was deleted
      }
      const byEmail =
        options.linkByEmail ?? this.app.config<'verified' | false | undefined>('oauth.linkByEmail') ?? 'verified'
      // only a verified email: anyone can open a provider account with someone else's address
      if (!user && byEmail === 'verified' && social.email && social.emailVerified) {
        const emailField = this.app.config<string | undefined>('auth.fields.email') ?? 'email'
        user = await users.findBy({ [emailField]: social.email.trim().toLowerCase() })
      }
      let created = false
      if (!user) {
        if (!options.create)
          throw new OAuthError('oauth.no_account', `No account matches this ${social.provider} sign-in`, 403)
        user = await options.create(social)
        created = true
      }
      await this.accounts.link(String(user.id), social)
      return { user, created }
    })

    const status = await auth.beginLogin(user)
    if (status === 'logged-in')
      await SocialLoginSucceeded.emit({ userId: String(user.id), provider: social.provider, created })
    return { status, user, created }
  }

  /** Link a provider account to the signed-in user (a "Connect GitHub" button in settings). */
  async link(ctx: HttpContext, social: OAuthUser): Promise<boolean> {
    const id = this.auth(ctx).id
    if (id === undefined) throw new OAuthError('oauth.not_signed_in', 'Sign in before linking an account', 401)
    return this.accounts.link(id, social)
  }
}
