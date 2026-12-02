import { test } from 'bun:test'
import { testApp } from '@cslug/testing'

const app = testApp()

test('the home page renders', async () => {
  await app.get('/').assertOk().assertSee('{{title}}')
})

test('an unknown page renders the app\'s 404 page; API clients get JSON', async () => {
  await app
    .get('/no-such-page')
    .header('accept', 'text/html') // what browsers send: resources/views/errors/404.vue
    .assertNotFound()
    .assertSee('Page not found')
    .assertSee('Back to the home page')
  await app.get('/no-such-page').header('accept', 'application/json').assertProblem(404, 'route.not_found')
})
