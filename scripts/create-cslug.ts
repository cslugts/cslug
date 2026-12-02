/**
 * Check `bun create cslug` end to end: scaffold each preset into a temporary folder, install this repository's
 * packages into its node_modules as npm would (and link the starter kit's vue, sass and compilers), then
 * typecheck it, build its assets (web, full) and run its own tests on a fresh database. A last web app, with
 * `--auth`, gets the other packages with `cslug add`, which must leave it compiling and passing, then every generator
 * (`make:crud` included, with its route), whose output must compile, build and pass its own tests too.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { RedisClient, SQL } from 'bun'
import { type Preset, scaffold } from '../packages/create-cslug/src/scaffold'

const root = realpathSync(join(import.meta.dir, '..'))
const thirdParty = join(root, 'apps/starter-kit/node_modules')

async function databaseUrl(): Promise<string | undefined> {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const file = Bun.file(join(root, '.env.test'))
  return (await file.exists()) ? /^DATABASE_URL=(.+)$/m.exec(await file.text())?.[1]?.trim() : undefined
}
const base = await databaseUrl()
if (!base) {
  console.log('create-cslug: skipped (no DATABASE_URL)')
  process.exit(0)
}
const redisUrl = Object.assign(new URL(process.env.REDIS_URL ?? 'redis://localhost:6379'), {
  pathname: '/13',
}).toString()
const admin = new SQL(Object.assign(new URL(base), { pathname: '/postgres' }).toString(), { max: 1 })
const work = mkdtempSync(join(tmpdir(), 'create-cslug-'))
let failed = false

const link = (app: string, name: string, target: string) => {
  const path = join(app, 'node_modules', name)
  mkdirSync(dirname(path), { recursive: true })
  symlinkSync(realpathSync(target), path, 'dir')
}
/**
 * A @cslug package as npm installs it: copied without its node_modules, so it resolves only what the app installed
 * (a symlink would also see the repository's dev dependencies and hide a missing optional package).
 */
const install = (app: string, name: string, source: string) =>
  cpSync(source, join(app, 'node_modules', name), {
    recursive: true,
    filter: (from) => !/\/(node_modules|tests)(\/|$)/.test(from.slice(source.length)),
  })

/**
 * Guide 28's social login, as written there: its SocialController, the nullable password, the routes, and a test
 * that signs in with the oauth fake (so the guide's code type-checks and runs in a fresh app).
 */
async function addSocialLogin(app: string) {
  const guide = await Bun.file(join(root, 'guides/28-social-login.md')).text()
  const files = new Map<string, string>()
  for (const [, path, body] of guide.matchAll(/```(?:ts|sql)\n(?:\/\/|--) ([\w./-]+\.(?:ts|sql))\n([\s\S]*?)```/g))
    if (path && body !== undefined) files.set(path, body)
  for (const path of [
    'app/controllers/auth/social-controller.ts',
    'app/tables/user-table.ts',
    'database/migrations/20261201_120000_password_optional.sql',
  ]) {
    const body = files.get(path)
    if (body === undefined) throw new Error(`guides/28-social-login.md has no ${path} block`)
    await Bun.write(join(app, path), body)
  }
  const routes = join(app, 'routes/web.ts')
  const source = await Bun.file(routes).text()
  await Bun.write(
    routes,
    `import { SocialController } from '#app/controllers/auth/social-controller'\n${source.replace(
      "  r.get('/', [HomeController, 'index']).name('home')",
      `  r.get('/', [HomeController, 'index']).name('home')
  r.get('/auth/:provider', [SocialController, 'redirect']).name('social.redirect')
  r.get('/auth/:provider/callback', [SocialController, 'callback']).name('social.callback')`,
    )}`,
  )
  await Bun.write(
    join(app, 'tests/feature/social-login.test.ts'),
    `import { expect, test } from 'bun:test'
import { resolve } from '@cslug/core'
import { SocialAccounts } from '@cslug/oauth'
import { testApp } from '@cslug/testing'
import { UserRepository } from '#app/repositories/user-repository'

const app = testApp({ fakes: ['oauth'] })

test('a GitHub sign-in creates the account, links it and signs in; the next one finds it', async () => {
  app.oauth.as('github', { id: '42', email: 'ada@example.test', name: 'Ada' })
  await app.get('/auth/github/callback').assertRedirect('/')
  await app.get('/dashboard').assertOk()
  const user = await resolve(UserRepository).findByOrFail({ email: 'ada@example.test' })
  expect(user.passwordHash).toBeNull()
  expect((await resolve(SocialAccounts).forUser(String(user.id))).map((a) => a.provider)).toEqual(['github'])
  await app.post('/logout').form({})
  await app.get('/auth/github/callback').assertRedirect('/')
  expect(await resolve(UserRepository).count()).toBe(1)
})
`,
  )
}

/** Guide 29's billing controller, as written there, with routes and a test that subscribes through the fake. */
async function addBilling(app: string) {
  const guide = await Bun.file(join(root, 'guides/29-billing.md')).text()
  const block = /```ts\n\/\/ app\/controllers\/billing-controller\.ts\n([\s\S]*?)```/.exec(guide)?.[1]
  if (!block) throw new Error('guides/29-billing.md has no app/controllers/billing-controller.ts block')
  await Bun.write(join(app, 'app/controllers/billing-controller.ts'), block)
  const routes = join(app, 'routes/web.ts')
  const source = await Bun.file(routes).text()
  await Bun.write(
    routes,
    `import { BillingController } from '#app/controllers/billing-controller'\nimport { subscribed } from '@cslug/billing'\n${source.replace(
      "r.post('/logout'",
      `r.post('/billing/checkout/:plan', [BillingController, 'checkout']).name('billing.checkout')
    r.post('/billing/portal', [BillingController, 'portal']).name('billing.portal')
    r.get('/reports', [HomeController, 'dashboard']).middleware(subscribed()).name('reports')
    r.post('/logout'`,
    )}`,
  )
  await Bun.write(
    join(app, 'tests/feature/billing.test.ts'),
    `import { test } from 'bun:test'
import { testApp } from '@cslug/testing'
import { UserFactory } from '#database/factories/user-factory'

const app = testApp({ fakes: ['billing'] })

test('a user subscribes through checkout, then reaches the subscriber page and the portal', async () => {
  const user = await UserFactory.create()
  await app.get('/reports').actingAs(user).assertRedirect('/billing')
  await app.post('/billing/checkout/pro').actingAs(user).form({}).assertRedirect()
  app.billing.assertCheckout({ price: 'price_pro_monthly', billable: user })
  await app.get('/reports').actingAs(user).assertOk()
  await app.post('/billing/portal').actingAs(user).form({}).assertRedirect()
  app.billing.assertPortal(user)
})
`,
  )
}

/** Guide 30's chatbot, as written there: agent, controller, job, channels, the chat island and the tests. */
async function addRealtime(app: string) {
  const guide = await Bun.file(join(root, 'guides/30-realtime.md')).text()
  const files = new Map<string, string>()
  for (const [, path, body] of guide.matchAll(
    /```(?:ts|vue)\n(?:\/\/|<!--) ([\w./-]+\.(?:ts|vue))(?: -->)?\n([\s\S]*?)```/g,
  ))
    if (path && body !== undefined) files.set(path, body)
  for (const path of [
    'app/agents/assistant-agent.ts',
    'app/controllers/chat-controller.ts',
    'app/jobs/ask-assistant-job.ts',
    'routes/channels.ts',
    'resources/components/chat-box.vue',
    'tests/feature/chat.test.ts',
  ]) {
    const body = files.get(path)
    if (body === undefined) throw new Error(`guides/30-realtime.md has no ${path} block`)
    await Bun.write(join(app, path), body)
  }
  const routes = join(app, 'routes/web.ts')
  const source = await Bun.file(routes).text()
  await Bun.write(
    routes,
    `import { ChatController } from '#app/controllers/chat-controller'\n${source.replace(
      "r.post('/logout'",
      `r.post('/chat', [ChatController, 'reply']).middleware(throttle('20/min')).name('chat.reply')
    r.post('/logout'`,
    )}`,
  )
}

/** Guide 31's flags, as written there: app/flags.ts, config/flags.ts, a controller, an island and the tests. */
async function addFlags(app: string) {
  const guide = await Bun.file(join(root, 'guides/31-feature-flags.md')).text()
  const files = new Map<string, string>()
  for (const [, path, body] of guide.matchAll(
    /```(?:ts|vue)\n(?:\/\/|<!--) ([\w./-]+\.(?:ts|vue))(?: -->)?\n([\s\S]*?)```/g,
  ))
    if (path && body !== undefined) files.set(path, body)
  for (const path of [
    'app/flags.ts',
    'config/flags.ts',
    'app/controllers/export-controller.ts',
    'resources/components/checkout-banner.vue',
    'tests/feature/flags.test.ts',
  ]) {
    const body = files.get(path)
    if (body === undefined) throw new Error(`guides/31-feature-flags.md has no ${path} block`)
    await Bun.write(join(app, path), body)
  }
  const routes = join(app, 'routes/web.ts')
  const source = await Bun.file(routes).text()
  await Bun.write(
    routes,
    `import { ExportController } from '#app/controllers/export-controller'\nimport { flag } from '@cslug/flags'\nimport { NewCheckout } from '#app/flags'\n${source.replace(
      "r.post('/logout'",
      `r.get('/exports', [ExportController, 'index']).name('exports')
    r.get('/checkout/new', [HomeController, 'dashboard']).middleware(flag(NewCheckout)).name('checkout.new')
    r.post('/logout'`,
    )}`,
  )
}

/** Guide 07's live validation: the register route declares its validator, and the guide's test runs. */
async function addLiveValidation(app: string) {
  const guide = await Bun.file(join(root, 'guides/07-validation.md')).text()
  const body = /```ts\n\/\/ tests\/feature\/live-validation\.test\.ts\n([\s\S]*?)```/.exec(guide)?.[1]
  if (!body) throw new Error('guides/07-validation.md has no tests/feature/live-validation.test.ts block')
  await Bun.write(join(app, 'tests/feature/live-validation.test.ts'), body)
  const routes = join(app, 'routes/web.ts')
  const source = await Bun.file(routes).text()
  const store =
    "r.post('/register', [RegisterController, 'store']).middleware(throttle('5/min')).name('register.store')"
  if (!source.includes(store))
    throw new Error('routes/web.ts: the register.store route changed; update addLiveValidation()')
  await Bun.write(
    routes,
    `import { RegisterValidator } from '#app/validators/register-validator'\n${source.replace(store, `${store}.validates(RegisterValidator)`)}`,
  )
}

/** Guide 05's pages from files: the docs pages and their test, as written there, under /docs. */
async function addPages(app: string) {
  const guide = await Bun.file(join(root, 'guides/05-routing-and-middleware.md')).text()
  const files = new Map<string, string>()
  for (const [, path, body] of guide.matchAll(
    /```(?:ts|vue)\n(?:\/\/|<!--) ([\w./()[\]-]+\.(?:ts|vue))(?: -->)?\n([\s\S]*?)```/g,
  ))
    if (path && body !== undefined) files.set(path, body)
  for (const path of [
    'resources/views/docs/index.vue',
    'resources/views/docs/guides/[slug].vue',
    'tests/feature/docs-pages.test.ts',
  ]) {
    const body = files.get(path)
    if (body === undefined) throw new Error(`guides/05-routing-and-middleware.md has no ${path} block`)
    mkdirSync(dirname(join(app, path)), { recursive: true })
    await Bun.write(join(app, path), body)
  }
  // what the guide's page loads from: an in-memory repository here
  await Bun.write(
    join(app, 'app/repositories/guide-repository.ts'),
    `import { inject } from '@cslug/core'

const guides = [{ slug: 'getting-started', title: 'Getting started', body: 'Install, then run cslug dev.' }]

@inject()
export class GuideRepository {
  async findBy({ slug }: { slug: string }) {
    return guides.find((g) => g.slug === slug) ?? null
  }
}
`,
  )
  const routes = join(app, 'routes/web.ts')
  const source = await Bun.file(routes).text()
  await Bun.write(
    routes,
    source.replace(
      "  r.get('/', [HomeController, 'index']).name('home')",
      `  r.get('/', [HomeController, 'index']).name('home')
  r.pages('docs', { prefix: '/docs', as: 'docs' })
  r.get('/docs/guides/legacy', () => 'An explicit route')`,
    ),
  )
  await Bun.write(
    join(app, 'tests/feature/docs-explicit.test.ts'),
    `import { test } from 'bun:test'
import { testApp } from '@cslug/testing'

const t = testApp()

test('an explicit route wins over the page that would answer', async () => {
  await t.get('/docs/guides/legacy').assertOk().assertSee('An explicit route')
})
`,
  )
}

/** Guide 05's request handler and its test, as written there, on PATCH /profile. */
async function addHandler(app: string) {
  const guide = await Bun.file(join(root, 'guides/05-routing-and-middleware.md')).text()
  const files = new Map<string, string>()
  for (const [, path, body] of guide.matchAll(/```ts\n\/\/ ([\w./-]+\.ts)\n([\s\S]*?)```/g))
    if (path && body !== undefined) files.set(path, body)
  for (const path of ['app/handlers/update-profile-handler.ts', 'tests/feature/profile.test.ts']) {
    const body = files.get(path)
    if (body === undefined) throw new Error(`guides/05-routing-and-middleware.md has no ${path} block`)
    mkdirSync(dirname(join(app, path)), { recursive: true })
    await Bun.write(join(app, path), body)
  }
  const routes = join(app, 'routes/web.ts')
  const source = await Bun.file(routes).text()
  await Bun.write(
    routes,
    `import { UpdateProfileHandler } from '#app/handlers/update-profile-handler'\n${source.replace(
      "  r.get('/', [HomeController, 'index']).name('home')",
      `  r.get('/', [HomeController, 'index']).name('home')
  r.patch('/profile', UpdateProfileHandler).name('profile.update')`,
    )}`,
  )
}

const step = async (name: string, label: string, cmd: string[], cwd: string, env: Record<string, string> = {}) => {
  console.log(`create-cslug ${name}: ${label}`)
  const proc = Bun.spawn(cmd, { cwd, env: { ...process.env, ...env }, stdout: 'inherit', stderr: 'inherit' })
  if ((await proc.exited) === 0) return true
  console.error(`create-cslug ${name}: ${label} failed`)
  failed = true
  return false
}

try {
  // the presets, then a web app with auth given the other packages with `cslug add`
  const cases: [label: string, preset: Preset, auth: boolean, add?: string][] = [
    ['api', 'api', false],
    ['web', 'web', false],
    ['full', 'full', false],
    ['web+add', 'web', true, 'queue,mail,storage,notification,webhook,ai,inspector,oauth,billing,realtime,flags,admin'],
  ]
  for (const [label, preset, auth, add] of cases) {
    const app = join(work, `${label.replace('+', '-')}-app`)
    await scaffold({ dir: app, preset, auth })
    const cli = join(app, 'node_modules/@cslug/cli/src/bin.ts') // the app's own, as `bunx cslug` runs it
    const linkAll = async () => {
      const pkg = (await Bun.file(join(app, 'package.json')).json()) as Record<string, Record<string, string>>
      for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
        if (existsSync(join(app, 'node_modules', dep))) continue
        if (dep.startsWith('@cslug/')) install(app, dep, join(root, 'packages', dep.slice(7)))
        else if (existsSync(join(thirdParty, dep))) link(app, dep, join(thirdParty, dep))
      }
    }
    await linkAll()
    if (add) {
      // what `bun add` would do, offline: the dependencies, then their links
      if (!(await step(label, `cslug add ${add}`, [process.execPath, cli, 'add', add, '--no-install'], app))) continue
      const pkgPath = join(app, 'package.json')
      const json = await Bun.file(pkgPath).json()
      // (admin brings its components, as `cslug add admin` does)
      for (const name of add.split(',').flatMap((n) => (n === 'admin' ? [n, 'vue-components'] : [n])))
        json.dependencies[`@cslug/${name}`] = json.dependencies['@cslug/core']
      await Bun.write(pkgPath, JSON.stringify(json, null, 2))
      await linkAll()
      // every generator, then the crud resource's route
      const generators: string[][] = [
        ['make:job', 'SendReminder'],
        ['make:mail', 'Welcome'],
        ['make:notification', 'ReminderDue'],
        ['make:policy', 'Booking'],
        ['make:view', 'pages/about'],
        ['make:component', 'day-card'],
        ['make:agent', 'Summarizer'],
        ['make:tool', 'LookupBooking'],
        ['make:crud', 'Claim', ...(add.split(',').includes('admin') ? ['--admin'] : [])],
      ]
      let generated = true
      for (const argv of generators)
        generated = (await step(label, `cslug ${argv.join(' ')}`, [process.execPath, cli, ...argv], app)) && generated
      if (!generated) continue
      const routes = join(app, 'routes/web.ts')
      const source = await Bun.file(routes).text()
      await Bun.write(
        routes,
        `import { ClaimController } from '#app/controllers/claim-controller'\n${source.replace(
          "r.post('/logout'",
          "r.resource('claims', ClaimController)\n    r.post('/logout'",
        )}`,
      )
      // the admin panel with the generated resource, behind sign-in
      if (add.split(',').includes('admin'))
        await Bun.write(
          routes,
          `import { admin } from '@cslug/admin'\nimport { ClaimResource } from '#app/admin/claim-resource'\n${(
            await Bun.file(routes).text()
          ).replace(
            "r.resource('claims', ClaimController)",
            "r.resource('claims', ClaimController)\n    admin(r, '/admin', { resources: [ClaimResource] })",
          )}`,
        )
      if (preset !== 'api' && add.split(',').includes('oauth')) await addSocialLogin(app)
      if (preset !== 'api' && add.split(',').includes('billing')) await addBilling(app)
      if (preset !== 'api' && add.split(',').includes('realtime')) await addRealtime(app)
      if (preset !== 'api' && add.split(',').includes('flags')) await addFlags(app)
      if (preset !== 'api') await addLiveValidation(app)
      if (preset !== 'api') await addPages(app)
      if (preset !== 'api') await addHandler(app)
    }
    const web = preset !== 'api'
    const typecheck = web
      ? join(app, 'node_modules/vue-tsc/bin/vue-tsc.js')
      : join(app, 'node_modules/typescript/bin/tsc')
    if (!(await step(label, 'typecheck', [process.execPath, typecheck, '-p', '.', '--noEmit'], app))) continue
    if (web && !(await step(label, 'build', [process.execPath, cli, 'build'], app))) continue

    const db = `create_cslug_${label.replace('+', '_')}_test`
    await admin.unsafe(`drop database if exists "${db}" with (force)`)
    await admin.unsafe(`create database "${db}"`)
    const redis = new RedisClient(redisUrl)
    await redis.send('FLUSHDB', [])
    redis.close()
    await step(label, 'tests', [process.execPath, 'test'], app, {
      DATABASE_URL: Object.assign(new URL(base), { pathname: `/${db}` }).toString(),
      REDIS_URL: redisUrl,
    })
    await admin.unsafe(`drop database if exists "${db}" with (force)`)
  }
} finally {
  await admin.close()
  rmSync(work, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
