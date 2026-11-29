import { afterAll, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Application, Logger, ServiceProvider } from '@cslug/core'
import { HttpProvider, json, Router } from '@cslug/http'
import { testApp } from '@cslug/testing'
import { OAuth, OAuthProvider } from '../src'

const root = mkdtempSync(join(tmpdir(), 'cslug-oauth-fake-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

class Routes extends ServiceProvider {
  boot() {
    this.app.resolve(Router).load((r) => {
      r.get('/auth/:provider', (ctx) =>
        ctx
          .resolve(OAuth)
          .driver(ctx.params.provider as string)
          .redirect(ctx, { returnTo: '/home' }),
      )
      r.get('/auth/:provider/callback', async (ctx) =>
        json(
          await ctx
            .resolve(OAuth)
            .driver(ctx.params.provider as string)
            .user(ctx),
        ),
      )
    })
  }
}

const t = testApp({
  async create() {
    const app = new Application({ root, configs: { app: { env: 'test' }, oauth: { providers: {} } } }).useProviders([
      Routes, // boots before HttpProvider, which compiles the routes
      HttpProvider,
      OAuthProvider,
    ])
    app.singleton(Logger, () => Logger.null())
    return app
  },
  fakes: ['oauth'],
  database: false,
})

test("fakes: ['oauth']: no provider is called, the redirect goes to the callback, user() is the faked person", async () => {
  const oauth = t.oauth
  oauth.as('github', { id: '42', email: 'ada@example.com', name: 'Ada' })
  oauth.assertNotRedirected()
  await t.get('/auth/github').assertRedirect('/auth/github/callback?code=fake&state=fake')
  oauth.assertRedirected('github')
  await t.get('/auth/github/callback').assertOk().assertJson({
    provider: 'github',
    id: '42',
    email: 'ada@example.com',
    emailVerified: true,
    returnTo: '/home',
  })
  oauth.deny('github')
  await t.get('/auth/github/callback').assertStatus(400)
})
