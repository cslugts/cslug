import { HttpProvider } from '@cslug/http'
import { VueProvider } from '@cslug/vue'
import { AppServiceProvider } from '#app/providers/app-service-provider'
// import { DatabaseProvider } from '@cslug/database'
// import { RedisProvider } from '@cslug/redis'

/**
 * One provider per installed @cslug/* package. Core (config, events, logger, i18n) needs none.
 * Pages need no database or Redis: without RedisProvider, cache, locks, rate limits and sessions live in memory (one
 * process). Uncomment them (and their imports) when the app needs them.
 */
export const providers = [
  // DatabaseProvider,
  // RedisProvider, // binds Redis drivers for Cache, Lock, RateLimiter, SessionStore, PubSub
  HttpProvider,
  VueProvider,
  AppServiceProvider,
]
