// End-to-end check against a running server: npm run smoke  (BASE_URL, SMOKE_API_KEY optional)
const base = process.env.BASE_URL ?? 'http://localhost:8080'
const key = process.env.SMOKE_API_KEY

function check(ok: boolean, what: string): void {
  if (!ok) throw new Error(`smoke test failed: ${what}`)
  console.log(`ok  ${what}`)
}

const health = await fetch(`${base}/health`)
check(health.ok, 'GET /health')

const page = await fetch(`${base}/`)
check(page.ok && (await page.text()).includes('Sentinela'), 'GET / serves the dashboard')

const headers: Record<string, string> = { 'content-type': 'application/json' }
if (key) headers['x-api-key'] = key
const now = Date.now()
let last: { decision?: string } = {}
// A stolen-card spree: the same card, nine purchases in nine minutes
for (let i = 0; i < 9; i++) {
  const res = await fetch(`${base}/v1/transactions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id: `smoke_${i}`,
      cardId: 'tok_smoke_card',
      amount: 45_000,
      currency: 'CRC',
      timestamp: new Date(now + i * 60_000).toISOString(),
      channel: 'pos',
      merchant: { name: 'Supermercado', mcc: '5411' },
      country: 'CR',
      location: { lat: 9.93, lon: -84.08, city: 'San José' },
    }),
  })
  check(res.ok, `POST /v1/transactions #${i + 1}`)
  last = (await res.json()) as { decision?: string }
}
check(last.decision === 'block', 'the ninth purchase in nine minutes is blocked')

const unauthorised = await fetch(`${base}/v1/transactions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
check(key ? unauthorised.status === 401 : unauthorised.status === 422, 'requests without a valid key are rejected')

const stream = await fetch(`${base}/v1/stream?seed=9&rate=20`, { signal: AbortSignal.timeout(3_000) })
const reader = stream.body?.getReader()
const chunk = reader ? new TextDecoder().decode((await reader.read()).value) : ''
await reader?.cancel()
check(chunk.includes('event: tx'), 'GET /v1/stream sends live events')
