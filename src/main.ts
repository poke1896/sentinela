import { serve } from '@hono/node-server'
import { buildDeps, createApp } from './app.js'
import { loadConfig } from './config.js'

const config = loadConfig()
const deps = buildDeps(config)
void deps.exchange.refresh()
const app = createApp(deps)

const server = serve({ fetch: app.fetch, port: config.port, hostname: '0.0.0.0' }, (info) => {
  console.info(
    JSON.stringify({
      event: 'listening',
      port: info.port,
      env: config.env,
      scoringAuth: config.apiKeys.length > 0 ? 'api-key' : 'open (development only)',
      webhook: config.webhook ? config.webhook.format : 'off',
    }),
  )
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), 10_000).unref()
  })
}
