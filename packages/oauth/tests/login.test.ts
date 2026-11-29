import { afterAll, describe, expect, test } from 'bun:test'
import { TwoFactor, totpCode } from '@cslug/auth'
import { EventBus } from '@cslug/core'
import { Database, sql } from '@cslug/database'
import { testApp } from '@cslug/testing'
import { SocialAccountLinked, SocialAccounts, SocialAccountUnlinked, SocialLoginSucceeded } from '../src'
import { fixtureApp, UserRepository } from './fixture/app'

const hasDb = !!process.env.DATABASE_URL

describe.skipIf(!hasDb)('social login: linked accounts and @cslug/auth', () => {
  let drop = async () => {}
  const t = testApp({
    async create() {
      const f = await fixtureApp()
      drop = f.drop
      return f.app
    },
    fakes: ['oauth'],
  })
  afterAll(async () => {
    await drop()
  })

  const users = () => t.resolve(UserRepository)
  const db = () => t.resolve(Database)
  const signIn = (provider = 'github', query = '') => t.get(`/auth/${provider}/callback${query}`)
  const events = () => {
    const seen: string[] = []
    const bus = t.resolve(EventBus)
    for (const e of [SocialAccountLinked, SocialAccountUnlinked, SocialLoginSucceeded])
      bus.on(e, (p) => {
        seen.push(`${e.eventName}:${(p as { provider: string }).provider}`)
      })
    return seen
  }

  test('a new person: the user is created, the account linked with its tokens encrypted, and they are signed in', async () => {
    const seen = events()
    t.oauth.as('github', {
      id: '42',
      email: 'ada@example.com',
      name: 'Ada',
      token: { accessToken: 'gho_secret', refreshToken: 'ghr_secret', scopes: ['read:user'] },
    })
    const res = await signIn().assertOk()
    expect(await res.json()).toMatchObject({ status: 'logged-in', created: true })
    await t.get('/me').assertJson({ email: 'ada@example.com' })

    const user = await users().findBy({ email: 'ada@example.com' })
    const [account] = await t.resolve(SocialAccounts).forUser(String(user?.id))
    expect(account).toMatchObject({
      provider: 'github',
      providerId: '42',
      email: 'ada@example.com',
      scopes: ['read:user'],
    })
    const raw = await db().one<{ accessToken: string }>(sql`select access_token from cslug_social_accounts`)
    expect(raw.accessToken).not.toContain('gho_secret') // encrypted at rest
    expect(await t.resolve(SocialAccounts).token(String(user?.id), 'github')).toMatchObject({
      accessToken: 'gho_secret',
      refreshToken: 'ghr_secret',
    })
    expect(seen).toEqual(['oauth.account_linked:github', 'oauth.login_succeeded:github'])
    // the audit log (@cslug/security) has both
    const actions = await db().many<{ action: string }>(sql`select action from cslug_audit_log order by created_at`)
    expect(actions.map((a) => a.action)).toEqual(
      expect.arrayContaining(['oauth.account_linked', 'oauth.login_succeeded', 'auth.login_succeeded']),
    )
  })

  test('the next sign-in finds the linked user (even with another email); a new token keeps the refresh token', async () => {
    t.oauth.as('github', {
      id: '42',
      email: 'ada@example.com',
      token: { accessToken: 'a1', refreshToken: 'r1', scopes: [] },
    })
    const first = (await (await signIn()).json()) as { userId: string }
    await t.get('/logout')
    t.oauth.as('github', { id: '42', email: 'ada.new@example.com', token: { accessToken: 'a2', scopes: [] } })
    const again = (await (await signIn().assertOk()).json()) as { userId: string; created: boolean }
    expect(again).toMatchObject({ userId: first.userId, created: false })
    expect(await users().count()).toBe(1)
    expect(await t.resolve(SocialAccounts).token(first.userId, 'github')).toMatchObject({
      accessToken: 'a2',
      refreshToken: 'r1',
    })
  })

  test('a verified email links to the existing user; an unverified one never does', async () => {
    const ada = await users().create({ email: 'ada@example.com', name: 'Ada', passwordHash: null })
    t.oauth.as('google', { id: 'g-1', email: 'ADA@example.com', emailVerified: true })
    expect(await (await signIn('google')).json()).toMatchObject({ status: 'logged-in', created: false, userId: ada.id })

    await t.get('/logout')
    t.oauth.as('github', { id: '7', email: 'ada@example.com', emailVerified: false })
    const refused = await signIn('github', '?nocreate=1')
    expect(refused.status).toBe(403)
    expect(await refused.body()).toContain('oauth.no_account')
    expect(await t.resolve(SocialAccounts).find('github', '7')).toBeUndefined()
  })

  test('signed in: the account is linked to the current user; taken or second accounts are 409', async () => {
    const ada = await users().create({ email: 'ada@example.com', name: 'Ada', passwordHash: null })
    const bob = await users().create({ email: 'bob@example.com', name: 'Bob', passwordHash: null })
    t.oauth.as('github', { id: 'bob-gh', email: 'bob@example.com' })
    await signIn() // links to bob by verified email
    await t.get('/logout')

    t.oauth.as('google', { id: 'ada-g', email: 'other@example.com', emailVerified: false })
    const linked = await (await signIn('google').actingAs(ada)).json()
    expect(linked).toMatchObject({ status: 'linked', userId: ada.id })
    expect((await t.resolve(SocialAccounts).forUser(String(ada.id))).map((a) => a.provider)).toEqual(['google'])

    t.oauth.as('github', { id: 'bob-gh', email: 'bob@example.com' })
    const taken = await signIn('github').actingAs(ada)
    expect(taken.status).toBe(409)
    expect(await taken.body()).toContain('oauth.account_taken')
    t.oauth.as('google', { id: 'ada-g-2', email: 'ada@example.com' })
    const second = await signIn('google').actingAs(ada)
    expect(second.status).toBe(409)
    expect(await second.body()).toContain('oauth.provider_linked')
    expect(bob.id).toBeDefined()
  })

  test('with two-factor authentication on, the sign-in waits for the code', async () => {
    const ada = await users().create({ email: 'ada@example.com', name: 'Ada', passwordHash: null })
    const twoFactor = t.resolve(TwoFactor)
    const { secret } = await twoFactor.enable(ada, ada.email)
    await twoFactor.confirm(ada, totpCode(secret, new Date()))
    t.oauth.as('github', { id: '42', email: 'ada@example.com' })
    expect(await (await signIn()).json()).toMatchObject({ status: 'two-factor', userId: ada.id })
    await t.get('/me').assertJson({ email: null })
  })

  test("unlink; a deleted user's account no longer signs anyone in", async () => {
    const seen = events()
    t.oauth.as('github', { id: '42', email: 'ada@example.com' })
    const { userId } = (await (await signIn()).json()) as { userId: string }
    expect(await t.resolve(SocialAccounts).unlink(userId, 'github')).toBe(true)
    expect(await t.resolve(SocialAccounts).unlink(userId, 'github')).toBe(false)
    expect(seen).toContain('oauth.account_unlinked:github')

    await t.get('/logout')
    t.oauth.as('gitlab', { id: '9', email: 'gone@example.com' })
    const { userId: gone } = (await (await signIn('gitlab')).json()) as { userId: string }
    await db().exec(sql`delete from users where id = ${gone}`)
    await t.get('/logout')
    const res = await signIn('gitlab', '?nocreate=1')
    expect(res.status).toBe(403)
    // with create, the account moves to the new user
    const { userId: fresh, created } = (await (await signIn('gitlab')).json()) as { userId: string; created: boolean }
    expect(created).toBe(true)
    expect((await t.resolve(SocialAccounts).find('gitlab', '9'))?.userId).toBe(fresh)
  })
})
