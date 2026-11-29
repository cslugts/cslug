import { type Application, CslugError } from '@cslug/core'
import { OAuthDriver, stateTtl } from './driver'
import { PROVIDERS } from './providers'
import type { OAuthConfig, ProviderDefinition } from './types'

/**
 * Social login: `oauth.driver('github').redirect(ctx)` sends the user to GitHub, and in the callback
 * `await oauth.driver('github').user(ctx)` returns who signed in. Providers are configured in `config/oauth.ts`.
 */
export class OAuth {
  private readonly custom = new Map<string, ProviderDefinition>()

  constructor(protected readonly app: Application) {}

  protected get config(): OAuthConfig {
    return this.app.config<OAuthConfig | undefined>('oauth') ?? {}
  }

  /** Add a provider (or replace a built-in one): `oauth.extend('acme', defineProvider({...}))`. */
  extend(name: string, definition: ProviderDefinition): this {
    this.custom.set(name, definition)
    return this
  }

  /** The providers that can be used: built in or added, and configured with a `clientId`. */
  get configured(): string[] {
    return Object.entries(this.config.providers ?? {})
      .filter(([name, c]) => c?.clientId && this.definition(name))
      .map(([name]) => name)
  }

  protected definition(name: string): ProviderDefinition | undefined {
    return this.custom.get(name) ?? PROVIDERS[name]
  }

  driver(name: string): OAuthDriver {
    const definition = this.definition(name)
    if (!definition)
      throw new CslugError(
        'oauth.unknown_provider',
        `Unknown OAuth provider "${name}" (built in: ${Object.keys(PROVIDERS).join(', ')}; add one with oauth.extend())`,
      )
    return new OAuthDriver(name, definition, this.config.providers?.[name] ?? {}, this.app, {
      stateTtl: stateTtl(this.config.stateTtl),
    })
  }
}
