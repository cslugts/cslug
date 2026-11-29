import { ServiceProvider } from '@cslug/core'
import { databaseAccountStore, SocialAccounts } from './accounts'
import { SocialLogin } from './login'
import { OAuth } from './oauth'

/**
 * Binds `OAuth` (social login) from `config/oauth.ts`, and `SocialAccounts` / `SocialLogin`. With
 * @cslug/database: the `cslug_social_accounts` migration and table.
 */
export class OAuthProvider extends ServiceProvider {
  register() {
    this.app.singleton(OAuth, () => new OAuth(this.app))
    this.app.singleton(SocialAccounts, () => new SocialAccounts(this.app))
    this.app.singleton(SocialLogin, (c) => new SocialLogin(this.app, c.resolve(SocialAccounts)))
  }

  async boot() {
    this.app.resolve(SocialAccounts).store = await databaseAccountStore(this.app)
  }
}
