import { defineRoutes } from '@cslug/http'
import { HomeController } from '#app/controllers/home-controller'

export default defineRoutes((r) => {
  r.get('/', [HomeController, 'index']).name('home')
})
