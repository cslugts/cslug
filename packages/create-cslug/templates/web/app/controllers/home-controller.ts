import { inject } from '@cslug/core'
import { view } from '@cslug/vue'
import Home from '#views/home.vue'

@inject()
export class HomeController {
  async index() {
    return view(Home, {})
  }
}
