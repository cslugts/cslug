/**
 * HTTP kernel micro-benchmark: what one request costs inside @cslug/http, with no network in between.
 *
 *   bun scripts/bench-http.ts                 # in-process: kernel.handle() for each route, µs per request
 *   bun scripts/bench-http.ts --serve [port]  # listen (default 3999) for an external load tool such as oha
 *
 * The app is set up like production: APP_ENV=production, LOG_LEVEL=error, the default global middleware, and about
 * 20 filler routes (static, parameters, one domain route) so route matching does real work.
 */
import { Application, inject } from '../packages/core/src'
import { type HttpContext, HttpKernel, HttpProvider, Router } from '../packages/http/src'

process.env.LOG_LEVEL = 'error'

@inject()
class ItemController {
  show({ params }: HttpContext) {
    return { id: Number(params.id), name: `item-${params.id}`, value: 42 }
  }
}

async function boot() {
  const app = new Application({
    root: '/nonexistent-cslug-bench-root',
    configs: {
      app: { url: 'http://127.0.0.1', key: 'k'.repeat(32), env: 'production' },
      http: { public: false },
    },
  })
  app.useProviders([HttpProvider])
  await app.start()
  app.resolve(Router).load((r) => {
    for (let i = 0; i < 8; i++) r.get(`/filler/static-${i}`, () => ({ i }))
    for (let i = 0; i < 8; i++) r.get(`/filler/${i}/:id`, ({ params }) => ({ i, id: params.id }))
    r.group({ domain: 'admin.example.test' }, (r) => r.get('/bench/json', () => ({ admin: true })))
    r.post('/bench/json', () => ({ posted: true }))
    r.get('/bench/json', () => ({ message: 'hello', n: 42 }))
    r.get('/bench/items/:id', [ItemController, 'show']).where('id', /^\d+$/)
  })
  return { app, kernel: app.resolve(HttpKernel).compile() }
}

async function measure(kernel: HttpKernel, path: string, total: number, concurrency = 64) {
  const url = `http://127.0.0.1:3999${path}`
  const once = async () => {
    const res = await kernel.handle(new Request(url), { ip: '127.0.0.1' })
    await res.arrayBuffer()
    if (res.status !== 200) throw new Error(`${path} answered ${res.status}`)
  }
  const run = async (n: number) => {
    for (let done = 0; done < n; done += concurrency)
      await Promise.all(Array.from({ length: Math.min(concurrency, n - done) }, once))
  }
  await run(Math.min(20_000, total)) // warm-up (JIT)
  Bun.gc(true)
  const started = performance.now()
  await run(total)
  const ms = performance.now() - started
  return { path, perRequestUs: (ms * 1000) / total, rps: total / (ms / 1000) }
}

const { app, kernel } = await boot()
const args = process.argv.slice(2)

if (args[0] === '--serve') {
  const port = Number(args[1] ?? 3999)
  kernel.listen({ port, hostname: '127.0.0.1' })
  console.log(`listening on http://127.0.0.1:${port}/bench/json and /bench/items/:id (Ctrl+C to stop)`)
} else {
  const total = Number(process.env.BENCH_REQUESTS ?? 200_000)
  console.log(`bun ${Bun.version}, ${total.toLocaleString()} requests per route, 64 at a time, in-process`)
  for (const path of ['/bench/json', '/bench/items/7']) {
    const r = await measure(kernel, path, total)
    console.log(
      `${r.path.padEnd(16)} ${r.perRequestUs.toFixed(2).padStart(7)} µs/request  ${Math.round(r.rps).toLocaleString().padStart(9)} req/s`,
    )
  }
  await app.shutdown()
}
