import { HttpError } from '@cslug/core'

/** A sign-in that failed: denied, expired, started in another browser, refused by the provider. 400 or 502. */
export class OAuthError extends HttpError {
  constructor(code: string, message: string, status = 400, options: { cause?: unknown } = {}) {
    super(code, message, { status, cause: options.cause })
  }
}
