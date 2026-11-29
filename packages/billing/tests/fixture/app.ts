/** The billing test app: a throwaway database, @cslug/billing with Stripe mocked at https://stripe.test. */
import { Application, Logger, type ProviderClass } from '@cslug/core'
import { DatabaseProvider } from '@cslug/database'
import { HttpProvider } from '@cslug/http'
import { SQL } from 'bun'
import { type BillingConfig, BillingProvider } from '../../src'

export const WEBHOOK_SECRET = 'whsec_test'

export async function fixtureApp(extra: ProviderClass[] = [], billing: BillingConfig = {}) {
  const url = process.env.DATABASE_URL as string
  const name = `cslug_billing_${process.pid}_${Math.random().toString(36).slice(2, 8)}`
  const admin = new SQL(Object.assign(new URL(url), { pathname: '/postgres' }).toString(), { max: 1 })
  await admin.unsafe(`create database "${name}"`)
  const app = new Application({
    root: import.meta.dir,
    configs: {
      app: { env: 'test', key: 'k'.repeat(32), url: 'https://example.test' },
      database: { url: Object.assign(new URL(url), { pathname: `/${name}` }).toString() },
      billing: {
        stripe: { secret: 'sk_test_x', webhookSecret: ['whsec_old', WEBHOOK_SECRET], baseUrl: 'https://stripe.test' },
        ...billing,
      },
    },
  })
  app.useProviders([...extra, DatabaseProvider, HttpProvider, BillingProvider])
  app.singleton(Logger, () => Logger.null())
  return {
    app,
    drop: async () => {
      await admin.unsafe(`drop database if exists "${name}" with (force)`)
      await admin.close()
    },
  }
}
