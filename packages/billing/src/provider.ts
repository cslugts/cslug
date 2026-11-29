import { arg, Command, ServiceProvider } from '@cslug/core'
import { addMigrations, Database, DatabaseProvider, sql } from '@cslug/database'
import { HttpKernel, HttpProvider, Router } from '@cslug/http'
import { WEBHOOK_MIGRATIONS, WebhookInbox } from '@cslug/webhook'
import { BILLING_MIGRATIONS, Billing } from './billing'
import type { BillingConfig } from './types'
import { BillingWebhooks } from './webhooks'

/** `cslug billing:sync [billableId]`: read subscriptions from the provider again (one billable, or every customer). */
export class BillingSyncCommand extends Command {
  static signature = 'billing:sync'
  static description = 'Read subscriptions from the payment provider again'
  static args = { billableId: arg.string().optional() }

  async handle({ billableId }: Command.Args<typeof BillingSyncCommand>) {
    const billing = this.app.resolve(Billing)
    const ids = billableId
      ? [billableId]
      : (
          await this.app
            .resolve(Database)
            .many<{ billableId: string }>(
              sql`select billable_id from cslug_billing_customers where provider = ${billing.driver.name}`,
            )
        ).map((c) => c.billableId)
    let count = 0
    for (const id of ids) count += (await billing.sync(id)).length
    this.success(`Synced ${count} subscription(s) for ${ids.length} customer(s)`)
    return 0
  }
}

/**
 * Billing: binds `Billing` and `BillingWebhooks`, adds the billing and webhook-inbox migrations, the provider's
 * webhook route (`billing.webhookPath`, outside sessions and CSRF) and `billing:sync`. Config: `config/billing.ts`.
 */
export class BillingProvider extends ServiceProvider {
  static dependsOn = [DatabaseProvider, HttpProvider]

  register() {
    addMigrations(WEBHOOK_MIGRATIONS)
    addMigrations(BILLING_MIGRATIONS)
    this.app.singleton(Billing, () => new Billing(this.app))
    this.app.singleton(
      BillingWebhooks,
      (c) => new BillingWebhooks(c.resolve(Billing), () => this.app.resolve(WebhookInbox)),
    )
    this.commands([BillingSyncCommand])
  }

  boot() {
    const webhooks = this.app.resolve(BillingWebhooks)
    this.app
      .resolve(WebhookInbox)
      .process(this.app.resolve(Billing).driver.name, (_id, event) => webhooks.process(event))
    const path = this.app.config<BillingConfig | undefined>('billing')?.webhookPath ?? '/billing/webhook'
    if (path === false) return
    this.app.resolve(Router).load((r) => {
      r.post(path, (ctx) => webhooks.handle(ctx)).name('billing.webhook')
    })
    this.app.resolve(HttpKernel).compile()
  }
}
