/** Server side of @cslug/admin: `AdminProvider` (the `make:admin-resource` command). */
import { ServiceProvider } from '@cslug/core'
import { MakeAdminResourceCommand } from './commands'

export { MakeAdminResourceCommand, resourceSource } from './commands'

export class AdminProvider extends ServiceProvider {
  register() {
    this.commands([MakeAdminResourceCommand])
  }
}
