/** A subscription row (`cslug_billing_subscriptions`), as the store returns it. */
export type SubscriptionRow = {
  id: string
  customerId: string
  name: string
  providerId: string
  status: string
  priceId: string | null
  quantity: number | null
  trialEndsAt: Date | null
  currentPeriodEnd: Date | null
  endsAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export type SubscriptionItem = {
  providerId: string
  priceId: string
  productId: string | null
  quantity: number | null
}

const ENDED = ['canceled', 'incomplete_expired']

/**
 * A subscription as last synced from Stripe, with the questions an app asks: is it active, on trial, cancelled
 * but still paid for (grace period), past due, ended? `now` comes from the app's `Clock`.
 */
export class Subscription {
  constructor(
    readonly row: SubscriptionRow,
    readonly items: SubscriptionItem[],
    private readonly now: () => Date,
  ) {}

  get name(): string {
    return this.row.name
  }
  /** Stripe's status: `trialing`, `active`, `past_due`, `canceled`, `unpaid`, `incomplete`, `paused`… */
  get status(): string {
    return this.row.status
  }
  /** The Stripe subscription id (`sub_…`). */
  get providerId(): string {
    return this.row.providerId
  }
  /** The price of its first item (most subscriptions have one). */
  get priceId(): string | null {
    return this.row.priceId
  }
  get quantity(): number | null {
    return this.row.quantity
  }
  get trialEndsAt(): Date | null {
    return this.row.trialEndsAt
  }
  get currentPeriodEnd(): Date | null {
    return this.row.currentPeriodEnd
  }
  /** When it stops (or stopped): set once it is cancelled, at the period end or at once. */
  get endsAt(): Date | null {
    return this.row.endsAt
  }

  /** It stopped: cancelled and past its end, or never completed. */
  ended(): boolean {
    if (ENDED.includes(this.status)) return true
    return this.endsAt !== null && this.endsAt.getTime() <= this.now().getTime()
  }

  /** Paying (or on trial), including the rest of a cancelled period. Not when past due, unpaid or paused. */
  active(): boolean {
    return !this.ended() && (this.status === 'active' || this.status === 'trialing')
  }

  onTrial(): boolean {
    return this.status === 'trialing' && !!this.trialEndsAt && this.trialEndsAt.getTime() > this.now().getTime()
  }

  /** Cancelled (at once or at the period end). */
  canceled(): boolean {
    return this.endsAt !== null || this.status === 'canceled'
  }

  /** Cancelled at the period end, which has not come yet: still active, it will not renew. */
  onGracePeriod(): boolean {
    return this.canceled() && !this.ended()
  }

  pastDue(): boolean {
    return this.status === 'past_due'
  }

  /** Checkout started but the first payment did not complete (3-D Secure pending, card declined). */
  incomplete(): boolean {
    return this.status === 'incomplete'
  }

  /** One of its items has this price. */
  hasPrice(price: string): boolean {
    return this.priceId === price || this.items.some((i) => i.priceId === price)
  }

  /** One of its items is for this product. */
  hasProduct(product: string): boolean {
    return this.items.some((i) => i.productId === product)
  }

  toJSON() {
    return {
      name: this.name,
      status: this.status,
      priceId: this.priceId,
      quantity: this.quantity,
      trialEndsAt: this.trialEndsAt,
      currentPeriodEnd: this.currentPeriodEnd,
      endsAt: this.endsAt,
      active: this.active(),
      onTrial: this.onTrial(),
      onGracePeriod: this.onGracePeriod(),
    }
  }
}
