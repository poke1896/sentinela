import { describe, expect, it, vi } from 'vitest'
import { buildDeps, createApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'

const KEY = 'test-api-key-0123456789abcdef'
const hacienda = async () =>
  new Response(JSON.stringify({ venta: { fecha: '2026-12-10', valor: 446.62 }, compra: { fecha: '2026-12-10', valor: 440.96 } }))

function makeApp(env: Record<string, string> = {}, fetchFn: typeof fetch = hacienda) {
  const deps = buildDeps(loadConfig({ NODE_ENV: 'test', ...env }), fetchFn)
  deps.stream = { maxDurationMs: 300, warmup: 50 }
  return { app: createApp(deps), deps }
}

const validTx = {
  id: 'txn_api_1',
  cardId: 'tok_api_card',
  amount: 25,
  currency: 'USD',
  timestamp: '2026-12-10T10:00:00-06:00',
  channel: 'ecommerce',
  merchant: { name: 'Tienda en línea', mcc: '5999' },
  country: 'CR',
}

const post = (app: ReturnType<typeof makeApp>['app'], body: unknown, headers: Record<string, string> = {}) =>
  app.request('/v1/transactions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

describe('config', () => {
  it('rejects short API keys', () => {
    expect(() => loadConfig({ API_KEYS: 'short' })).toThrow(/24 characters/)
  })

  it('parses keys and webhook settings', () => {
    const c = loadConfig({ API_KEYS: `${KEY}, ${KEY}x`, ALERT_WEBHOOK_URL: 'https://hooks.slack.com/x', ALERT_WEBHOOK_FORMAT: 'slack' })
    expect(c.apiKeys).toHaveLength(2)
    expect(c.webhook).toEqual({ url: 'https://hooks.slack.com/x', secret: undefined, format: 'slack' })
  })
})

describe('HTTP API', () => {
  it('serves the dashboard with a strict content security policy', async () => {
    const { app } = makeApp()
    const res = await app.request('/')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('Sentinela')
    const csp = res.headers.get('content-security-policy') ?? ''
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(res.headers.get('strict-transport-security')).toContain('max-age=')
    const etag = res.headers.get('etag') ?? ''
    expect((await app.request('/', { headers: { 'if-none-match': etag } })).status).toBe(304)
  })

  it('serves self-hosted fonts and the bundled script', async () => {
    const { app } = makeApp()
    const font = await app.request('/fonts/plex-sans-400.woff2')
    expect(font.status).toBe(200)
    expect(font.headers.get('content-type')).toBe('font/woff2')
    expect(font.headers.get('cache-control')).toContain('immutable')
    expect((await app.request('/fonts/missing.woff2')).status).toBe(404)
    expect((await app.request('/app.js')).headers.get('content-type')).toContain('javascript')
    expect((await app.request('/app.css')).status).toBe(200)
  })

  it('reports health, rules and the official exchange rate', async () => {
    const { app, deps } = makeApp()
    await deps.exchange.refresh()
    const health = (await (await app.request('/health')).json()) as { status: string; exchangeRate: { source: string } }
    expect(health).toMatchObject({ status: 'ok', exchangeRate: { source: 'hacienda' } })
    const rules = (await (await app.request('/v1/rules')).json()) as { rules: unknown[]; thresholds: { block: number } }
    expect(rules.rules).toHaveLength(11)
    expect(rules.thresholds.block).toBe(70)
    const fx = (await (await app.request('/v1/exchange-rate')).json()) as { rate: number }
    expect(fx.rate).toBe(446.62)
  })

  it('scores a valid transaction, converting dollars at the Hacienda rate', async () => {
    const { app, deps } = makeApp()
    await deps.exchange.refresh()
    const res = await post(app, validTx)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = (await res.json()) as { decision: string; amountCrc: number }
    expect(body.decision).toBe('approve')
    expect(body.amountCrc).toBeCloseTo(25 * 446.62, 2)
  })

  it('explains validation errors and rejects bad JSON', async () => {
    const { app } = makeApp()
    const res = await post(app, { ...validTx, amount: -5, country: 'costa rica' })
    expect(res.status).toBe(422)
    const body = (await res.json()) as { issues: { path: string }[] }
    expect(body.issues.map((i) => i.path)).toEqual(expect.arrayContaining(['amount', 'country']))
    expect((await post(app, '{not json')).status).toBe(400)
  })

  it('rejects oversized bodies', async () => {
    const { app } = makeApp()
    const res = await post(app, { ...validTx, merchant: { name: 'x'.repeat(20_000), mcc: '5999' } })
    expect(res.status).toBe(413)
  })

  it('requires a valid API key when keys are configured', async () => {
    const { app } = makeApp({ API_KEYS: KEY })
    expect((await post(app, validTx)).status).toBe(401)
    expect((await post(app, validTx, { 'x-api-key': `${KEY}-wrong` })).status).toBe(401)
    expect((await post(app, validTx, { 'x-api-key': KEY })).status).toBe(200)
  })

  it('keeps scoring closed in production until keys are configured', async () => {
    const { app } = makeApp({ NODE_ENV: 'production' })
    expect((await post(app, validTx)).status).toBe(503)
  })

  it('pushes a webhook alert when a payment is blocked', async () => {
    const calls: string[] = []
    const fetchFn: typeof fetch = async (url) => {
      calls.push(String(url))
      return String(url).includes('hacienda') ? hacienda() : new Response(null, { status: 204 })
    }
    const { app, deps } = makeApp(
      { ALERT_WEBHOOK_URL: 'https://bank.example/alerts', ALERT_WEBHOOK_SECRET: 'webhook-secret-for-tests-0123456789' },
      fetchFn,
    )
    const risky = { ...validTx, amount: 2_000_000, currency: 'CRC', country: 'NG', merchant: { name: 'Cripto', mcc: '6051' } }
    for (let i = 0; i < 9; i++) await post(app, { ...risky, id: `burst_${i}` })
    await vi.waitFor(() => expect(deps.notifier?.delivered).toBeGreaterThan(0))
    expect(calls.some((u) => u.startsWith('https://bank.example/alerts'))).toBe(true)
  })

  it('returns the offline evaluation', async () => {
    const { app } = makeApp()
    const res = await app.request('/v1/evaluation')
    const body = (await res.json()) as { transactions: number; attacks: { rate: number } }
    expect(body.transactions).toBe(20_000)
    expect(body.attacks.rate).toBeGreaterThan(0.9)
    const ev = body as unknown as {
      transactions: number
      frauds: number
      byRule: Record<string, { hits: number; hitsOnFraud: number; precision: number }>
      scoreHistogram: { legit: number; fraud: number }[]
      thresholds: { review: number; block: number }
    }
    expect(ev.scoreHistogram).toHaveLength(20)
    expect(ev.scoreHistogram.reduce((n, b) => n + b.legit + b.fraud, 0)).toBe(ev.transactions)
    expect(ev.scoreHistogram.reduce((n, b) => n + b.fraud, 0)).toBe(ev.frauds)
    expect(ev.thresholds).toEqual({ review: 40, block: 70 })
    for (const r of Object.values(ev.byRule)) {
      expect(r.hitsOnFraud).toBeLessThanOrEqual(r.hits)
      if (r.hits > 0) expect(r.precision).toBeCloseTo(r.hitsOnFraud / r.hits, 2)
    }
    expect(Object.keys(ev.byRule)).toContain('velocity')
  }, 20_000)

  it('streams live scored transactions over Server-Sent Events', async () => {
    const { app } = makeApp()
    const res = await app.request('/v1/stream?seed=5&rate=20')
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    const text = await res.text()
    expect(text).toContain('event: tx')
    expect(text).toContain('event: end')
    const first = text.split('\n').find((l) => l.startsWith('data: {"id"'))
    const tx = JSON.parse(first?.slice(6) ?? '{}') as { card: string; decision: string }
    expect(tx.card).toMatch(/^\d{4}$/)
    expect(['approve', 'review', 'block']).toContain(tx.decision)
  })

  it('adds explainability fields to stream events', async () => {
    const { app } = makeApp()
    const text = await (await app.request('/v1/stream?seed=5&rate=20')).text()
    const first = text.split('\n').find((l) => l.startsWith('data: {"id"'))
    const tx = JSON.parse(first?.slice(6) ?? '{}') as {
      hits: { rule: string; points: number }[]
      reasons: string[]
      mcc: string
      amount: number
      currency: string
      profile: { txCount: number; typicalCrc: number; knownCountries: string[]; knownDevices: number; lastCity: string | null }
      latencyMicros: number
    }
    expect(tx.hits).toHaveLength(tx.reasons.length)
    expect(tx.mcc).toMatch(/^\d{4}$/)
    expect(tx.amount).toBeGreaterThan(0)
    expect(['CRC', 'USD']).toContain(tx.currency)
    expect(tx.profile.txCount).toBeGreaterThanOrEqual(0)
    expect(Array.isArray(tx.profile.knownCountries)).toBe(true)
    expect(typeof tx.profile.knownDevices).toBe('number')
    expect(tx.latencyMicros).toBeGreaterThanOrEqual(0)
  })

  it('serves the OpenAPI document', async () => {
    const { app } = makeApp()
    const res = await app.request('/openapi.json')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600')
    const doc = (await res.json()) as { openapi: string; paths: Record<string, unknown> }
    expect(doc.openapi).toBe('3.1.0')
    for (const p of ['/v1/transactions', '/v1/evaluation', '/v1/rules', '/v1/exchange-rate', '/v1/stream', '/health']) {
      expect(doc.paths).toHaveProperty(p)
    }
  })

  it('returns JSON 404s', async () => {
    const { app } = makeApp()
    const res = await app.request('/nope')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })
})

describe('phoneChangedHoursAgo (SIM swap signal)', () => {
  const transfer = { ...validTx, id: 'txn_sim', cardId: 'tok_sim_card', amount: 300_000, currency: 'CRC', merchant: { name: 'Envío de dinero', mcc: '4829' } }

  it('validates the optional field', async () => {
    const { app } = makeApp()
    for (const bad of [-1, '5', null, 1e9]) expect((await post(app, { ...transfer, phoneChangedHoursAgo: bad })).status).toBe(422)
  })

  it('does nothing when absent and scores the transfer when present', async () => {
    const { app } = makeApp()
    const without = (await (await post(app, transfer)).json()) as { hits: { rule: string }[] }
    expect(without.hits.map((h) => h.rule)).not.toContain('sim_swap')
    const withField = (await (await post(app, { ...transfer, id: 'txn_sim2', cardId: 'tok_sim_card2', phoneChangedHoursAgo: 3 })).json()) as { hits: { rule: string; points: number }[] }
    expect(withField.hits.find((h) => h.rule === 'sim_swap')?.points).toBe(65)
  })

  it('documents the field in OpenAPI', async () => {
    const { app } = makeApp()
    const doc = JSON.stringify(await (await app.request('/openapi.json')).json())
    expect(doc).toContain('phoneChangedHoursAgo')
    expect(doc).toContain('account_takeover')
  })
})
