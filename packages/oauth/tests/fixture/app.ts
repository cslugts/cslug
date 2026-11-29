/** The social login test app: users, @cslug/auth, the linked accounts table, the audit log. */

import { AuthProvider, authenticate } from '@cslug/auth'
import { Application, inject, Logger, resolve, ServiceProvider } from '@cslug/core'
import { DatabaseProvider, id, Repository, table, text, timestamps } from '@cslug/database'
import { type HttpContext, HttpProvider, Router } from '@cslug/http'
import { session } from '@cslug/http/middleware'
import { SecurityProvider } from '@cslug/security'
import { SQL } from 'bun'
import { OAuth, OAuthProvider, SocialLogin } from '../../src'

export const users = table('users', {
  id: id(),
  email: text(),
  name: text(),
  passwordHash: text().nullable(),
  ...timestamps(),
})

@inject()
export class UserRepository extends Repository(users) {}

type Auth = { userOrNull(): { email: string } | null; logout(): Promise<void> }

class Routes extends ServiceProvider {
  boot() {
    this.app.resolve(Router).load(
      (r) => {
        r.get('/auth/:provider', (ctx) =>
          ctx
            .resolve(OAuth)
            .driver(ctx.params.provider as string)
            .redirect(ctx),
        )
        r.get('/auth/:provider/callback', async (ctx: HttpContext) => {
          const social = await ctx
            .resolve(OAuth)
            .driver(ctx.params.provider as string)
            .user(ctx)
          const create = ctx.request.query('nocreate')
            ? undefined
            : (s: typeof social) =>
                resolve(UserRepository).create({
                  email: s.email ?? `${s.provider}-${s.id}@example.test`,
                  name: s.name ?? 'New',
                  passwordHash: null,
                })
          const result = await ctx.resolve(SocialLogin).login(ctx, social, { create })
          return { status: result.status, created: result.created, userId: result.user.id }
        })
        r.get('/logout', async (ctx) => {
          await (ctx as unknown as { auth: Auth }).auth.logout()
          return { ok: true }
        })
        r.get('/me', (ctx) => ({ email: (ctx as unknown as { auth: Auth }).auth.userOrNull()?.email ?? null }))
      },
      { middleware: [session(), authenticate()] }, // routes/web.ts without CSRF (GET only)
    )
  }
}

/** A throwaway database (from DATABASE_URL) and the app on it. */
export async function fixtureApp() {
  const url = process.env.DATABASE_URL as string
  const name = `cslug_oauth_${process.pid}_${Math.random().toString(36).slice(2, 8)}`
  const admin = new SQL(Object.assign(new URL(url), { pathname: '/postgres' }).toString(), { max: 1 })
  await admin.unsafe(`create database "${name}"`)
  const app = new Application({
    root: import.meta.dir,
    configs: {
      app: { env: 'test', key: 'k'.repeat(32), url: 'https://example.test' },
      database: { url: Object.assign(new URL(url), { pathname: `/${name}` }).toString() },
      auth: { users: UserRepository, passwords: { memoryCost: 4096, timeCost: 1 } },
      security: { csp: false },
      oauth: { providers: { github: { clientId: 'gh' }, google: { clientId: 'g' } } },
    },
  })
  app.useProviders([Routes, DatabaseProvider, AuthProvider, HttpProvider, SecurityProvider, OAuthProvider])
  app.singleton(Logger, () => Logger.null())
  return {
    app,
    drop: async () => {
      await admin.unsafe(`drop database if exists "${name}" with (force)`)
      await admin.close()
    },
  }
}
