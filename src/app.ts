import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { requestId } from 'hono/request-id'
import { secureHeaders } from 'hono/secure-headers'
import { streamSSE } from 'hono/streaming'
import type { Config } from './config.js'
import { CREDIT_BANDS, CREDIT_KNOCKOUTS, CREDIT_SCALING, CreditRequestSchema, SCORECARD, scoreCredit } from './credit/scorecard.js'
import { FraudEngine } from './engine/engine.js'
import { MemoryProfileStore } from './engine/profile.js'
import { RISKY_MCC, RULES, THRESHOLDS } from './engine/rules.js'
import { auditSubject, IdentityEngine } from './identity/engine.js'
import { AUTH_RULES } from './identity/rules.js'
import { AuthEventSchema } from './identity/types.js'
import { TransactionSchema } from './engine/types.js'
import { rateLimit } from './http/rateLimit.js'
import { ExchangeRateProvider } from './integrations/exchange-rate.js'
import { WebhookNotifier } from './integrations/webhook.js'
import { AuditLog } from './security/audit.js'
import { evaluate, type Evaluation } from './sim/evaluate.js'
import { evaluateIdentity, type IdentityEvaluation } from './sim/identity-evaluate.js'
import { Simulator } from './sim/simulator.js'
import { openApiSpec } from './openapi.js'
import { assets, fonts } from './web/assets.generated.js'

type Env = { Variables: { requestId: string } }

export interface AppDeps {
  config: Config
  engine: FraudEngine
  /** Authentication-event scorer (Active Directory / sign-in attack detection). */
  identity: IdentityEngine
  exchange: ExchangeRateProvider
  notifier: WebhookNotifier | undefined
  /** Tamper-evident log of review/block, auth and credit decisions. */
  audit: AuditLog
  /** Live demo stream tuning (tests shorten it). */
  stream?: { maxDurationMs?: number; warmup?: number; maxConcurrent?: number }
}

export function buildDeps(config: Config, fetchFn: typeof fetch = fetch): AppDeps {
  const exchange = new ExchangeRateProvider({
    fallback: config.usdCrcFallback,
    fetch: fetchFn,
    ...(config.exchangeRateUrl ? { url: config.exchangeRateUrl } : {}),
  })
  const engine = new FraudEngine({ store: new MemoryProfileStore(config.maxCards), usdToCrc: exchange.rate })
  const notifier = config.webhook
    ? new WebhookNotifier({
        url: config.webhook.url,
        format: config.webhook.format,
        fetch: fetchFn,
        ...(config.webhook.secret ? { secret: config.webhook.secret } : {}),
      })
    : undefined
  return { config, engine, identity: new IdentityEngine(), exchange, notifier, audit: new AuditLog() }
}

const digest = (s: string) => createHash('sha256').update(s).digest()

function clientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
    // Only a well-formed address is used as a rate-limit key: free text from a header must not pick buckets
    if (forwarded && isIP(forwarded) !== 0) return forwarded
  }
  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming
  return incoming?.socket?.remoteAddress ?? 'unknown'
}

export function createApp(deps: AppDeps): Hono<Env> {
  const { config, engine, identity, exchange, notifier, audit } = deps
  const app = new Hono<Env>()
  const keyDigests = config.apiKeys.map(digest)

  app.use(requestId())
  const common = {
    strictTransportSecurity: 'max-age=63072000; includeSubDomains; preload',
    crossOriginResourcePolicy: 'same-origin',
    referrerPolicy: 'no-referrer',
  } as const
  const apiHeaders = secureHeaders({ ...common, contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } })
  const pageHeaders = secureHeaders({
    ...common,
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'"],
      connectSrc: ["'self'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: ["'none'"],
    },
  })
  const pagePaths = new Set(['/', '/app.js', '/app.css'])
  app.use((c, next) => (pagePaths.has(c.req.path) || c.req.path.startsWith('/fonts/') ? pageHeaders(c, next) : apiHeaders(c, next)))
  // API answers default to no-store; routes that are meant to be cached (rates, scorecard, spec) set their own value
  app.use(async (c, next) => {
    await next()
    if (!pagePaths.has(c.req.path) && !c.req.path.startsWith('/fonts/') && !c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store')
  })
  app.use(bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: 'payload_too_large' }, 413) }))
  // JSON only. A cross-site <form> can only send text/plain, urlencoded or multipart, so refusing those
  // stops a "simple request" from reaching the scoring logic without a CORS preflight.
  app.use(async (c, next) => {
    if (c.req.method === 'POST' && !/^application\/json\s*(;|$)/i.test(c.req.header('content-type') ?? '')) {
      return c.json({ error: 'unsupported_media_type', message: 'Content-Type must be application/json' }, 415)
    }
    await next()
  })

  // Only a key that really is configured gets its own bucket. Bucketing by whatever the caller sends would let
  // an attacker dodge the limit (and grow the table) by rotating random X-API-Key values.
  const isValidKey = (given: string | undefined): boolean => {
    const d = digest(given ?? '')
    // Compare digests (fixed length) in constant time against every key, no early exit
    let ok = false
    for (const k of keyDigests) ok = timingSafeEqual(k, d) || ok
    return ok
  }
  const perClient = rateLimit({
    limit: 600,
    windowMs: 60_000,
    keyOf: (c) => {
      const given = c.req.header('x-api-key')
      return given && isValidKey(given) ? `key:${digest(given).toString('hex')}` : `ip:${clientIp(c, config.trustProxy)}`
    },
  })

  // ---- Dashboard (assets embedded at build time) ----
  const serveAsset = (asset: { body: string; etag: string }, type: string, cache: string) => (c: Context) => {
    c.header('ETag', asset.etag)
    c.header('Cache-Control', cache)
    if (c.req.header('if-none-match') === asset.etag) return c.body(null, 304)
    c.header('Content-Type', type)
    return c.body(asset.body)
  }
  app.get('/', serveAsset(assets.html, 'text/html; charset=utf-8', 'no-cache'))
  app.get('/app.js', serveAsset(assets.js, 'text/javascript; charset=utf-8', 'public, max-age=300'))
  app.get('/app.css', serveAsset(assets.css, 'text/css; charset=utf-8', 'public, max-age=300'))
  const fontBytes = new Map(Object.entries(fonts).map(([name, f]) => [name, { bytes: Buffer.from(f.base64, 'base64'), etag: f.etag }]))
  app.get('/fonts/:name', (c) => {
    const font = fontBytes.get(c.req.param('name'))
    if (!font) return c.json({ error: 'not_found' }, 404)
    c.header('ETag', font.etag)
    c.header('Cache-Control', 'public, max-age=31536000, immutable')
    if (c.req.header('if-none-match') === font.etag) return c.body(null, 304)
    c.header('Content-Type', 'font/woff2')
    return c.body(new Uint8Array(font.bytes))
  })

  app.get('/health', (c) =>
    c.json({
      status: 'ok',
      trackedCards: engine.trackedCards,
      exchangeRate: exchange.current,
      webhook: notifier ? { delivered: notifier.delivered, failed: notifier.failed, dropped: notifier.dropped } : null,
    }),
  )

  app.get('/v1/rules', (c) =>
    c.json({
      thresholds: { review: THRESHOLDS.review, block: THRESHOLDS.block },
      rules: RULES.map((r) => ({ id: r.id, description: r.description, descriptionEn: r.descriptionEn })),
      riskyMerchantCategories: RISKY_MCC,
      parameters: THRESHOLDS,
    }),
  )

  app.get('/v1/exchange-rate', async (c) => {
    if (exchange.isStale()) await exchange.refresh()
    c.header('Cache-Control', 'public, max-age=300')
    return c.json(exchange.current)
  })

  // ---- Scoring API ----
  app.post('/v1/transactions', perClient, async (c) => {
    if (keyDigests.length === 0 && config.env === 'production') {
      return c.json({ error: 'scoring_disabled', message: 'Configure API_KEYS to enable scoring in production' }, 503)
    }
    if (keyDigests.length > 0) {
      if (!isValidKey(c.req.header('x-api-key'))) return c.json({ error: 'invalid_api_key' }, 401)
    }
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'invalid_json' }, 400)
    }
    const parsed = TransactionSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'invalid_transaction', issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) }, 422)
    }
    const assessment = engine.assess(parsed.data)
    if (notifier) void notifier.notify(parsed.data, assessment)
    if (assessment.decision !== 'approve') {
      audit.append({ kind: 'tx_decision', subject: assessment.cardId, decision: assessment.decision, score: assessment.score })
    }
    c.header('Cache-Control', 'no-store')
    return c.json(assessment)
  })

  // ---- Credit scorecard (illustrative personal-loan model; stores no applicant data) ----
  app.get('/v1/credit/scorecard', (c) => {
    c.header('Cache-Control', 'public, max-age=3600')
    return c.json({
      scorecard: SCORECARD,
      scaling: { basePoints: CREDIT_SCALING.BASE_POINTS, baseOdds: CREDIT_SCALING.BASE_ODDS, pdo: CREDIT_SCALING.PDO },
      bands: CREDIT_BANDS,
      knockouts: CREDIT_KNOCKOUTS,
    })
  })

  app.post('/v1/credit/score', perClient, async (c) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'invalid_json' }, 400)
    }
    const parsed = CreditRequestSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'invalid_request', issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) }, 400)
    }
    const result = scoreCredit(parsed.data)
    // Random short reference: lets an auditor match a decision without storing income or identity
    const reference = `app_${randomBytes(4).toString('hex')}`
    audit.append({ kind: 'credit_decision', subject: reference, decision: result.decision, score: result.points })
    c.header('Cache-Control', 'no-store')
    return c.json({ reference, ...result })
  })

  // ---- Identity: authentication-event scoring (defensive; reads events the bank's own systems produced) ----
  app.get('/v1/auth/rules', (c) => {
    c.header('Cache-Control', 'public, max-age=3600')
    return c.json({
      thresholds: { review: THRESHOLDS.review, block: THRESHOLDS.block },
      rules: AUTH_RULES.map((r) => ({
        id: r.id,
        description: r.description,
        descriptionEn: r.descriptionEn,
        tactic: r.tactic,
        tacticEn: r.tacticEn,
        technique: r.technique,
        techniqueEn: r.techniqueEn,
        points: r.points,
      })),
      parameters: THRESHOLDS.identity,
    })
  })

  app.post('/v1/auth/assess', perClient, async (c) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'invalid_json' }, 400)
    }
    const parsed = AuthEventSchema.safeParse(body)
    if (!parsed.success) {
      return c.json({ error: 'invalid_auth_event', issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) }, 422)
    }
    const assessment = identity.assess(parsed.data)
    if (assessment.decision !== 'approve') {
      // The audit subject is a keyed hash of the account name: the log never holds the name or the source address
      audit.append({ kind: 'auth_decision', subject: auditSubject(parsed.data.user), decision: assessment.decision, score: assessment.score })
    }
    c.header('Cache-Control', 'no-store')
    return c.json(assessment)
  })

  let cachedIdentityEvaluation: IdentityEvaluation | undefined
  app.get('/v1/auth/evaluation', (c) => {
    cachedIdentityEvaluation ??= evaluateIdentity(2026)
    c.header('Cache-Control', 'public, max-age=3600')
    return c.json(cachedIdentityEvaluation)
  })

  // ---- Tamper-evident audit log ----
  app.get('/v1/audit', (c) => {
    const requested = Math.trunc(Number(c.req.query('limit') ?? 50))
    const limit = Number.isFinite(requested) ? Math.min(200, Math.max(1, requested)) : 50
    c.header('Cache-Control', 'no-store')
    return c.json({ anchor: audit.anchor, entries: audit.tail(limit) })
  })

  app.get('/v1/audit/verify', (c) => {
    c.header('Cache-Control', 'no-store')
    return c.json(audit.verify())
  })

  app.get('/openapi.json', (c) => {
    c.header('Cache-Control', 'public, max-age=3600')
    return c.json(openApiSpec)
  })

  // ---- Offline evaluation against labelled simulated data ----
  let cachedEvaluation: Evaluation | undefined
  app.get('/v1/evaluation', (c) => {
    cachedEvaluation ??= evaluate(2026, 20_000)
    c.header('Cache-Control', 'public, max-age=3600')
    return c.json(cachedEvaluation)
  })

  // ---- Live demo: a simulated card network scored in real time (Server-Sent Events) ----
  const streamCfg = { maxDurationMs: 50_000, warmup: 4_000, maxConcurrent: 40, ...deps.stream }
  let openStreams = 0
  const streamLimit = rateLimit({ limit: 30, windowMs: 60_000, keyOf: (c) => `sse:${clientIp(c, config.trustProxy)}` })

  app.get('/v1/stream', streamLimit, (c) => {
    if (openStreams >= streamCfg.maxConcurrent) return c.json({ error: 'too_many_streams' }, 503)
    const seed = Math.min(1_000_000, Math.max(1, Math.trunc(Number(c.req.query('seed')) || 1)))
    const perSecond = Math.min(20, Math.max(1, Math.trunc(Number(c.req.query('rate')) || 5)))
    c.header('Cache-Control', 'no-store')
    c.header('X-Accel-Buffering', 'no')

    return streamSSE(c, async (stream) => {
      openStreams += 1
      let closed = false
      stream.onAbort(() => {
        closed = true
      })
      try {
        // Each viewer gets an isolated network, so nobody sees (or pollutes) anyone else's data
        const sim = new Simulator({ seed, fraudRate: 0.03 })
        const demoEngine = new FraudEngine({ usdToCrc: exchange.rate })
        for (let i = 0; i < streamCfg.warmup; i++) demoEngine.assess(sim.next().tx)

        const started = Date.now()
        let id = 0
        while (!closed && Date.now() - started < streamCfg.maxDurationMs) {
          const ev = sim.next()
          const profile = demoEngine.snapshot(ev.tx.cardId)
          const t0 = performance.now()
          const a = demoEngine.assess(ev.tx)
          const latencyMicros = Math.round((performance.now() - t0) * 1000 * 10) / 10
          await stream.writeSSE({
            event: 'tx',
            id: String(++id),
            data: JSON.stringify({
              id: ev.tx.id,
              at: ev.tx.timestamp,
              card: ev.last4,
              merchant: ev.tx.merchant.name,
              city: ev.tx.location?.city ?? null,
              country: ev.tx.country,
              channel: ev.tx.channel,
              amountCrc: a.amountCrc,
              amount: ev.tx.amount,
              currency: ev.tx.currency,
              mcc: ev.tx.merchant.mcc,
              score: a.score,
              decision: a.decision,
              reasons: a.hits.map((h) => h.reason),
              reasonsEn: a.hits.map((h) => h.reasonEn),
              hits: a.hits.map((h) => ({ rule: h.rule, points: h.points })),
              profile,
              latencyMicros,
              truth: { fraud: ev.fraud, scenario: ev.scenario },
            }),
          })
          await stream.sleep(1000 / perSecond)
        }
        if (!closed) await stream.writeSSE({ event: 'end', data: JSON.stringify({ nextSeed: (seed % 1_000_000) + 1 }) })
      } finally {
        openStreams -= 1
      }
    })
  })

  app.notFound((c) => c.json({ error: 'not_found' }, 404))
  app.onError((err, c) => {
    console.error(JSON.stringify({ event: 'unhandled_error', message: err.message, requestId: c.get('requestId') }))
    return c.json({ error: 'internal_error' }, 500)
  })
  return app
}
