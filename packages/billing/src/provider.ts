import { arg, Command, ServiceProvider } from '@cslug/core'
import { addMigrations, Database, DatabaseProvider, sql } from '@cslug/database'
import { HttpKernel, HttpProvider, Router } from '@cslug/http'
import { WEBHOOK_MIGRATIONS, WebhookInbox } from '@cslug/webhook'
import { BILLING_MIGRATIONS, Billing } from './billing'
import type { BillingConfig } from './types'
import { StripeWebhooks } from './webhooks'

/** `cslug billing:sync [billableId]`: read subscriptions from Stripe again (one billable, or every customer). */
export class BillingSyncCommand extends Command {
  static signature = 'billing:sync'
  static description = 'Read subscriptions from Stripe again'
  static args = { billableId: arg.string().optional() }

  async handle({ billableId }: Command.Args<typeof BillingSyncCommand>) {
    const billing = this.app.resolve(Billing)
    const ids = billableId
      ? [billableId]
      : (
          await this.app
            .resolve(Database)
            .many<{ billableId: string }>(sql`select billable_id from cslug_billing_customers`)
        ).map((c) => c.billableId)
    let count = 0
    for (const id of ids) count += (await billing.sync(id)).length
    this.success(`Synced ${count} subscription(s) for ${ids.length} customer(s)`)
    return 0
  }
}

/**
 * Billing with Stripe: binds `Billing` and `StripeWebhooks`, adds the billing and webhook-inbox migrations, the
 * webhook route (`billing.webhookPath`, outside sessions and CSRF) and `billing:sync`. Config: `config/billing.ts`.
 */
export class BillingProvider extends ServiceProvider {
  static dependsOn = [DatabaseProvider, HttpProvider]

  register() {
    addMigrations(WEBHOOK_MIGRATIONS)
    addMigrations(BILLING_MIGRATIONS)
    this.app.singleton(Billing, () => new Billing(this.app))
    this.app.singleton(
      StripeWebhooks,
      (c) =>
        new StripeWebhooks(
          c.resolve(Billing),
          () => this.app.resolve(WebhookInbox),
          () => this.app.config<BillingConfig | undefined>('billing') ?? {},
        ),
    )
    this.commands([BillingSyncCommand])
  }

  boot() {
    const webhooks = this.app.resolve(StripeWebhooks)
    this.app.resolve(WebhookInbox).process('stripe', (_id, event) => webhooks.process(event as never))
    const path = this.app.config<BillingConfig | undefined>('billing')?.webhookPath ?? '/billing/webhook'
    if (path === false) return
    this.app.resolve(Router).load((r) => {
      r.post(path, (ctx) => webhooks.handle(ctx)).name('billing.webhook')
    })
    this.app.resolve(HttpKernel).compile()
  }
}
