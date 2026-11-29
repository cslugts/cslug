import { HttpError, UnauthorizedError } from '@cslug/core'
import { type MiddlewareFn, redirect } from '@cslug/http'
import { Billing } from './billing'
import type { Billable } from './types'

/** The part of @cslug/auth's `ctx.auth` used here (typed locally: auth is an optional peer). */
type AuthLike = { userOrNull(): Billable | null }

/**
 * Only for billables with an active subscription (`name`, default `default`; with `price` when given). Others are
 * sent to `redirect` (default `billing.redirect`, else `/billing`), or get a 402 `billing.subscription_required`
 * when they asked for JSON. Put it after `auth()`: without a signed-in user it answers 401.
 */
export const subscribed =
  (name = 'default', options: { price?: string; redirect?: string } = {}): MiddlewareFn =>
  async (ctx, next) => {
    const user = (ctx as unknown as { auth?: AuthLike }).auth?.userOrNull()
    if (!user) throw new UnauthorizedError()
    if (await ctx.resolve(Billing).subscribed(user, name, { price: options.price })) return next()
    if (ctx.request.wantsJson())
      throw new HttpError('billing.subscription_required', 'This needs an active subscription.', { status: 402 })
    const to = options.redirect ?? ctx.app.config<string | undefined>('billing.redirect') ?? '/billing'
    return redirect().to(to).toResponse(ctx)
  }
