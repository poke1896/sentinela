// Vercel entry point (Node.js runtime). Serverless instances do not share memory, so
// card profiles live per instance here; a production deployment would back the
// ProfileStore with Redis. The live demo stream is self-contained and unaffected.
import { handle } from 'hono/vercel'
import { buildDeps, createApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'

const deps = buildDeps(loadConfig())
await deps.exchange.refresh()
const handler = handle(createApp(deps))

export const GET = handler
export const POST = handler
export const OPTIONS = handler
export const HEAD = handler
