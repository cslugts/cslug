import { join } from 'node:path'
import { type Application, ConflictError, CslugError, Encrypter } from '@cslug/core'
import { SocialAccountLinked, SocialAccountUnlinked } from './events'
import type { OAuthToken, OAuthUser } from './types'

export const OAUTH_MIGRATIONS = join(import.meta.dir, '../migrations')

/** A provider account linked to a user (`cslug_social_accounts`), without its tokens. */
export type SocialAccount = {
  id: string
  userId: string
  provider: string
  providerId: string
  email: string | null
  expiresAt: Date | null
  scopes: string[]
  createdAt: Date
  updatedAt: Date
}

type Row = Omit<SocialAccount, 'scopes'> & { scopes: string; accessToken: string | null; refreshToken: string | null }

/** The table, through @cslug/database (set by `OAuthProvider` when it is installed). */
export type AccountStore = {
  one(where: { provider: string; providerId: string } | { userId: string; provider: string }): Promise<Row | null>
  forUser(userId: string): Promise<Row[]>
  insert(row: Omit<Row, 'createdAt' | 'updatedAt'>): Promise<void>
  update(
    id: string,
    values: Pick<Row, 'email' | 'accessToken' | 'refreshToken' | 'expiresAt' | 'scopes'>,
  ): Promise<void>
  remove(userId: string, provider: string): Promise<boolean>
  transaction<T>(fn: () => Promise<T>): Promise<T>
}

const toAccount = ({ accessToken: _a, refreshToken: _r, scopes, ...row }: Row): SocialAccount => ({
  ...row,
  scopes: scopes ? scopes.split(' ') : [],
})

/**
 * The provider accounts linked to users: `cslug_social_accounts`, one row per provider account, at most one per
 * provider and user. Tokens are encrypted with `APP_KEY`. Needs @cslug/database.
 */
export class SocialAccounts {
  /** @internal set by `OAuthProvider` */
  store?: AccountStore

  constructor(private readonly app: Application) {}

  private get db(): AccountStore {
    if (!this.store)
      throw new CslugError('oauth.no_database', 'Linked accounts need @cslug/database (and `cslug migrate`)')
    return this.store
  }

  private get storeTokens(): boolean {
    return this.app.config<boolean | undefined>('oauth.storeTokens') !== false
  }

  /** The account a provider id is linked to. */
  async find(provider: string, providerId: string): Promise<SocialAccount | undefined> {
    const row = await this.db.one({ provider, providerId })
    return row ? toAccount(row) : undefined
  }

  /** A user's linked accounts. */
  async forUser(userId: string): Promise<SocialAccount[]> {
    return (await this.db.forUser(userId)).map(toAccount)
  }

  /**
   * Link `social` to the user, or refresh its email and tokens when it already is. 409 `oauth.account_taken` when
   * the provider account belongs to someone else, `oauth.provider_linked` when the user has another account of
   * this provider. True when the link is new (`SocialAccountLinked` is emitted).
   */
  async link(userId: string, social: OAuthUser): Promise<boolean> {
    const encrypt = (value: string | undefined) =>
      value && this.storeTokens ? this.app.resolve(Encrypter).encrypt(value) : null
    const values = {
      email: social.email,
      accessToken: encrypt(social.token.accessToken),
      refreshToken: encrypt(social.token.refreshToken),
      expiresAt: social.token.expiresAt ? new Date(social.token.expiresAt) : null,
      scopes: social.token.scopes.join(' '),
    }
    const existing = await this.db.one({ provider: social.provider, providerId: social.id })
    if (existing) {
      if (existing.userId !== userId)
        throw new ConflictError(
          'oauth.account_taken',
          { provider: social.provider },
          `This ${social.provider} account is linked to another user`,
        )
      // a provider sends the refresh token on the first consent only: keep it
      await this.db.update(existing.id, { ...values, refreshToken: values.refreshToken ?? existing.refreshToken })
      return false
    }
    if (await this.db.one({ userId, provider: social.provider }))
      throw new ConflictError(
        'oauth.provider_linked',
        { provider: social.provider },
        `Another ${social.provider} account is linked already`,
      )
    await this.db.insert({
      id: Bun.randomUUIDv7(),
      userId,
      provider: social.provider,
      providerId: social.id,
      ...values,
    })
    await SocialAccountLinked.emit({ userId, provider: social.provider, providerId: social.id })
    return true
  }

  /** Unlink the user's account of this provider. False when there was none. */
  async unlink(userId: string, provider: string): Promise<boolean> {
    const removed = await this.db.remove(userId, provider)
    if (removed) await SocialAccountUnlinked.emit({ userId, provider })
    return removed
  }

  /** The stored (decrypted) tokens of the user's account at this provider, to call its API. */
  async token(userId: string, provider: string): Promise<OAuthToken | undefined> {
    const row = await this.db.one({ userId, provider })
    if (!row?.accessToken) return undefined
    const decrypt = (v: string | null) => (v ? this.app.resolve(Encrypter).decrypt(v) : undefined)
    return {
      accessToken: decrypt(row.accessToken) as string,
      ...(row.refreshToken ? { refreshToken: decrypt(row.refreshToken) } : {}),
      ...(row.expiresAt ? { expiresAt: new Date(row.expiresAt).getTime() } : {}),
      scopes: row.scopes ? row.scopes.split(' ') : [],
    }
  }

  /** @internal */
  transaction<T>(fn: () => Promise<T>): Promise<T> {
    return this.store ? this.store.transaction(fn) : fn()
  }
}

/** The store on @cslug/database, or undefined when it is not installed (migrations registered when it is). */
export async function databaseAccountStore(app: Application): Promise<AccountStore | undefined> {
  const db = await import('@cslug/database').catch(() => undefined)
  if (!db || !app.has(db.Database)) return undefined
  db.addMigrations(OAUTH_MIGRATIONS)
  const { sql } = db
  const database = () => app.resolve(db.Database)
  return {
    one: (where) =>
      database().maybeOne<Row>(
        'providerId' in where
          ? sql`select * from cslug_social_accounts where provider = ${where.provider} and provider_id = ${where.providerId}`
          : sql`select * from cslug_social_accounts where user_id = ${where.userId} and provider = ${where.provider}`,
      ),
    forUser: (userId) =>
      database().many<Row>(sql`select * from cslug_social_accounts where user_id = ${userId} order by created_at`),
    insert: async (r) => {
      await database().exec(sql`insert into cslug_social_accounts
        (id, user_id, provider, provider_id, email, access_token, refresh_token, expires_at, scopes)
        values (${r.id}, ${r.userId}, ${r.provider}, ${r.providerId}, ${r.email}, ${r.accessToken}, ${r.refreshToken},
          ${r.expiresAt}, ${r.scopes})`)
    },
    update: async (id, v) => {
      await database().exec(sql`update cslug_social_accounts set email = ${v.email}, access_token = ${v.accessToken},
        refresh_token = ${v.refreshToken}, expires_at = ${v.expiresAt}, scopes = ${v.scopes}, updated_at = now()
        where id = ${id}`)
    },
    remove: async (userId, provider) =>
      (await database().exec(
        sql`delete from cslug_social_accounts where user_id = ${userId} and provider = ${provider}`,
      )) > 0,
    transaction: (fn) => database().transaction(fn),
  }
}
