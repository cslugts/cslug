import { ForbiddenError, NotFoundError } from '@cslug/core'
import { type MiddlewareFn, redirect } from '@cslug/http'
import type { FlagRef, FlagValue } from './define'
import { Flags } from './flags'

/**
 * Only when the flag is on for the signed-in user (or has this `value`): otherwise a 404 (the page does not exist
 * for them), a 403 with `status: 403`, or a redirect to `redirect`. Put it after `auth()` for per-user flags.
 */
export const flag =
  (ref: FlagRef, options: { value?: FlagValue; status?: 403 | 404; redirect?: string } = {}): MiddlewareFn =>
  async (ctx, next) => {
    const flags = ctx.resolve(Flags)
    const on =
      options.value === undefined
        ? await flags.active(ref)
        : JSON.stringify(await flags.value(ref)) === JSON.stringify(options.value)
    if (on) return next()
    if (options.redirect && !ctx.request.wantsJson()) return redirect().to(options.redirect).toResponse(ctx)
    if (options.status === 403) throw new ForbiddenError('flags.off', 'This feature is not available to you.')
    throw new NotFoundError('route')
  }
