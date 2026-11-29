import { HttpError } from '@cslug/core'

/**
 * The payment provider refused a request (400, with the provider's `type` and `code`) or could not be reached
 * (502).
 */
export class BillingError extends HttpError {
  constructor(
    code: string,
    message: string,
    status = 502,
    readonly provider: { type?: string; code?: string; param?: string } = {},
    options: { cause?: unknown } = {},
  ) {
    super(code, message, { status, cause: options.cause })
  }
}

/** The configured driver cannot do this (`billing.unsupported`, 501): Omise has no customer portal, for one. */
export class BillingUnsupportedError extends HttpError {
  constructor(
    readonly driver: string,
    readonly feature: string,
  ) {
    super('billing.unsupported', `The ${driver} billing driver does not support ${feature}.`, { status: 501 })
  }
}
