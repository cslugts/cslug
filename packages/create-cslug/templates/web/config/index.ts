import type { Typed } from '@cslug/core'
import app from './app'
import cache from './cache'
import database from './database'
import http from './http'
import i18n from './i18n'
import log from './log'
import redis from './redis'
import session from './session'

export const configs = { app, http, database, redis, cache, session, i18n, log }

declare module '@cslug/core' {
  /** Types `config('...')`. */
  interface Config extends Typed<typeof configs> {}
}
