import type { Application } from '@cslug/core'
import type { HttpContext, Redirect } from '@cslug/http'
import { redirect } from '@cslug/http'
import { OAuthDriver, OAuthError } from './driver'
import { OAuth } from './oauth'
import type { OAuthUser } from './types'

type FakeUser = Partial<Omit<OAuthUser, 'provider'>> & { id: string }

/** A driver that never leaves the app: `redirect()` goes straight to the callback, `user()` is the faked user. */
class FakeDriver extends OAuthDriver {
  constructor(
    private readonly fake: OAuthFake,
    base: OAuthDriver,
  ) {
    super(base.name, { endpoints: () => base.endpoints, scopes: [], profile: async () => ({}) as never }, {}, fake.app_)
  }

  override async redirect(_ctx: HttpContext, options: { returnTo?: string } = {}): Promise<Redirect> {
    this.fake.redirects.push({ provider: this.name, returnTo: options.returnTo })
    this.fake.returnTo.set(this.name, options.returnTo)
    const callback = this.fake.callbackPath(this.name)
    return redirect().to(`${callback}?code=fake&state=fake`)
  }

  override async user(): Promise<OAuthUser> {
    const user = this.fake.userFor(this.name)
    const returnTo = this.fake.returnTo.get(this.name)
    return returnTo === undefined ? user : { ...user, returnTo }
  }

  override async userFromToken(): Promise<OAuthUser> {
    return this.fake.userFor(this.name)
  }

  override async userFromIdToken(): Promise<OAuthUser> {
    return this.fake.userFor(this.name)
  }
}

/**
 * `fakes: ['oauth']`: no provider is called. `t.oauth.as('github', { id: '42', email: 'ada@example.com' })`, then
 * the app's redirect route goes straight to its callback, where `user(ctx)` returns that person.
 */
export class OAuthFake extends OAuth {
  readonly redirects: { provider: string; returnTo?: string }[] = []
  /** @internal */
  readonly returnTo = new Map<string, string | undefined>()
  private readonly users = new Map<string, FakeUser | 'denied'>()

  constructor(app: Application) {
    super(app)
  }

  /** @internal */
  get app_(): Application {
    return this.app
  }

  /** Who signs in with `provider` from now on. Email defaults to verified. */
  as(provider: string, user: FakeUser): this {
    this.users.set(provider, user)
    return this
  }

  /** The next sign-ins with `provider` are cancelled by the user (`oauth.denied`). */
  deny(provider: string): this {
    this.users.set(provider, 'denied')
    return this
  }

  /** @internal */
  callbackPath(provider: string): string {
    const target = this.config.providers?.[provider]?.redirect ?? `/auth/${provider}/callback`
    return /^https?:\/\//.test(target) ? new URL(target).pathname : target
  }

  /** @internal */
  userFor(provider: string): OAuthUser {
    const user = this.users.get(provider)
    if (user === 'denied') throw new OAuthError('oauth.denied', `The ${provider} sign-in was cancelled`)
    if (!user) throw new Error(`No fake ${provider} user: call t.oauth.as('${provider}', { id, email })`)
    return {
      provider,
      email: null,
      emailVerified: user.email !== undefined && user.email !== null,
      name: null,
      nickname: null,
      avatar: null,
      raw: {},
      ...user,
      token: user.token ?? { accessToken: `fake-${provider}-token`, scopes: [] },
    }
  }

  override driver(name: string): OAuthDriver {
    return new FakeDriver(this, super.driver(name))
  }

  assertRedirected(provider: string): void {
    if (!this.redirects.some((r) => r.provider === provider))
      throw new Error(
        `Expected a redirect to ${provider}, got ${this.redirects.map((r) => r.provider).join(', ') || 'none'}`,
      )
  }

  assertNotRedirected(): void {
    if (this.redirects.length)
      throw new Error(`Expected no OAuth redirect, got ${this.redirects.map((r) => r.provider).join(', ')}`)
  }
}

/** `fakes: ['oauth']`. */
export function installOAuthFake(app: Application): OAuthFake {
  const fake = new OAuthFake(app)
  app.swap(OAuth, fake)
  return fake
}
