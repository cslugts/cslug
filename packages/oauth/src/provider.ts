import { ServiceProvider } from '@cslug/core'
import { OAuth } from './oauth'

/** Binds `OAuth` (social login) from `config/oauth.ts`. */
export class OAuthProvider extends ServiceProvider {
  register() {
    this.app.singleton(OAuth, () => new OAuth(this.app))
  }
}
