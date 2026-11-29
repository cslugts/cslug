import { HttpError } from '@cslug/core'

/** Stripe refused a request (400, with Stripe's `type` and `code`) or could not be reached (502). */
export class BillingError extends HttpError {
  constructor(
    code: string,
    message: string,
    status = 502,
    readonly stripe: { type?: string; code?: string; param?: string } = {},
    options: { cause?: unknown } = {},
  ) {
    super(code, message, { status, cause: options.cause })
  }
}
