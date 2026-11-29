/** Server side of @cslug/admin: `AdminProvider` (the `make:admin-resource` and `admin:publish` commands). */
import { ServiceProvider } from '@cslug/core'
import { AdminPublishCommand, MakeAdminResourceCommand } from './commands'

export { AdminPublishCommand, MakeAdminResourceCommand, publishedView, resourceSource } from './commands'

export class AdminProvider extends ServiceProvider {
  register() {
    this.commands([MakeAdminResourceCommand, AdminPublishCommand])
  }
}
