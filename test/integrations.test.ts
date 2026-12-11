import { describe, expect, it, vi } from 'vitest'
import type { Assessment, Transaction } from '../src/engine/types.js'
import { ExchangeRateProvider, HACIENDA_USD_URL } from '../src/integrations/exchange-rate.js'
import { SIGNATURE_HEADER, sign, TIMESTAMP_HEADER, verify, WebhookNotifier } from '../src/integrations/webhook.js'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const hacienda = (valor: number) => json({ venta: { fecha: '2026-12-10', valor }, compra: { fecha: '2026-12-10', valor: valor - 6 } })

describe('ExchangeRateProvider (Ministerio de Hacienda)', () => {
  it('starts on the fallback and switches to the official rate', async () => {
    const fetch = vi.fn(async () => hacienda(446.62))
    const p = new ExchangeRateProvider({ fallback: 450, fetch })
    expect(p.current).toMatchObject({ rate: 450, source: 'fallback' })
    await p.refresh()
    expect(p.current).toMatchObject({ rate: 446.62, source: 'hacienda', date: '2026-12-10' })
    expect(fetch).toHaveBeenCalledWith(HACIENDA_USD_URL, expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })

  it('keeps the last good rate when the service fails', async () => {
    const responses = [hacienda(446.62), json({ error: 'down' }, 503)]
    let now = 0
    const p = new ExchangeRateProvider({ fetch: async () => responses.shift() as Response, now: () => now, ttlMs: 1000 })
    await p.refresh()
    now = 5000
    await p.refresh()
    expect(p.current.rate).toBe(446.62)
  })

  it('rejects malformed or absurd values', async () => {
    const p = new ExchangeRateProvider({ fallback: 450, fetch: async () => hacienda(4.5) })
    await p.refresh()
    expect(p.current).toMatchObject({ rate: 450, source: 'fallback' })
    const q = new ExchangeRateProvider({ fallback: 450, fetch: async () => json({ unexpected: true }) })
    await q.refresh()
    expect(q.current.source).toBe('fallback')
  })

  it('survives network errors and timeouts', async () => {
    const p = new ExchangeRateProvider({
      fallback: 451,
      timeoutMs: 20,
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('timeout')))),
    })
    await p.refresh()
    expect(p.current.rate).toBe(451)
  })

  it('shares one request between concurrent callers and refreshes lazily when stale', async () => {
    const fetch = vi.fn(async () => hacienda(446.62))
    let now = 0
    const p = new ExchangeRateProvider({ fetch, now: () => now, ttlMs: 1000 })
    await Promise.all([p.refresh(), p.refresh(), p.refresh()])
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(p.rate()).toBe(446.62) // fresh: no new request
    expect(fetch).toHaveBeenCalledTimes(1)
    now = 2000
    p.rate() // stale: background refresh
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  })
})

const tx: Transaction = {
  id: 'txn_1',
  cardId: 'tok_abcdef1234',
  amount: 250_000,
  currency: 'CRC',
  timestamp: '2026-12-10T02:00:00-06:00',
  channel: 'atm',
  merchant: { name: 'Cajero automático', mcc: '6011' },
  country: 'CR',
}
const blocked: Assessment = {
  transactionId: 'txn_1',
  cardId: tx.cardId,
  score: 80,
  decision: 'block',
  hits: [{ rule: 'night_cash', points: 40, reason: 'Retiro de ₡250 000 en cajero a las 02:00 de la madrugada', reasonEn: '₡250,000 ATM withdrawal at 02:00 a.m.' }],
  amountCrc: 250_000,
  evaluatedAt: '2026-12-10T08:00:00Z',
}
const SECRET = 'webhook-secret-for-tests-0123456789'

describe('webhook signatures', () => {
  const ts = '1765353600'
  it('verifies what it signs', () => {
    const sig = sign(SECRET, ts, '{"a":1}')
    expect(sig).toMatch(/^sha256=[0-9a-f]{64}$/)
    expect(verify(SECRET, ts, '{"a":1}', sig, Number(ts))).toBe(true)
  })

  it('rejects tampered bodies, wrong secrets and replays', () => {
    const sig = sign(SECRET, ts, '{"a":1}')
    expect(verify(SECRET, ts, '{"a":2}', sig, Number(ts))).toBe(false)
    expect(verify('another-secret-of-enough-length', ts, '{"a":1}', sig, Number(ts))).toBe(false)
    expect(verify(SECRET, ts, '{"a":1}', sig, Number(ts) + 3600)).toBe(false)
    expect(verify(SECRET, 'not-a-number', '{"a":1}', sig, Number(ts))).toBe(false)
    expect(verify(SECRET, ts, '{"a":1}', 'sha256=short', Number(ts))).toBe(false)
  })
})

describe('WebhookNotifier', () => {
  const instant = async (): Promise<void> => {}

  it('refuses insecure or unsigned configurations', () => {
    expect(() => new WebhookNotifier({ url: 'http://example.com/hook', secret: SECRET })).toThrow(/https/)
    expect(() => new WebhookNotifier({ url: 'https://example.com/hook' })).toThrow(/SECRET/)
    expect(() => new WebhookNotifier({ url: 'http://localhost:9000/hook', secret: SECRET })).not.toThrow()
    expect(() => new WebhookNotifier({ url: 'https://hooks.slack.com/services/x', format: 'slack' })).not.toThrow()
  })

  it('sends a signed alert with a masked card and no redirects', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 204 }))
    const n = new WebhookNotifier({ url: 'https://bank.example/alerts', secret: SECRET, fetch, now: () => 1_765_353_600_000 })
    expect(await n.notify(tx, blocked)).toBe(true)
    const init = fetch.mock.calls[0]?.[1] as RequestInit
    const headers = new Headers(init.headers)
    const body = String(init.body)
    expect(verify(SECRET, headers.get(TIMESTAMP_HEADER) ?? '', body, headers.get(SIGNATURE_HEADER) ?? '', 1_765_353_600)).toBe(true)
    expect(init.redirect).toBe('error')
    const payload = JSON.parse(body) as Record<string, unknown>
    expect(payload).toMatchObject({ event: 'transaction.blocked', card: '…1234', score: 80 })
    expect(body).not.toContain('tok_abcdef1234')
    expect(n.delivered).toBe(1)
  })

  it('formats Slack messages in plain Spanish', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response('ok'))
    const n = new WebhookNotifier({ url: 'https://hooks.slack.com/services/x', format: 'slack', fetch })
    await n.notify(tx, { ...blocked, decision: 'review' })
    const { text } = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)) as { text: string }
    expect(text).toContain('Transacción en revisión')
    expect(text).toContain('₡250')
  })

  it('does not alert on approved payments', async () => {
    const fetch = vi.fn()
    const n = new WebhookNotifier({ url: 'https://bank.example/alerts', secret: SECRET, fetch })
    expect(await n.notify(tx, { ...blocked, decision: 'approve' })).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('retries server errors with backoff, but not client errors', async () => {
    const flaky = vi.fn().mockResolvedValueOnce(new Response(null, { status: 502 })).mockRejectedValueOnce(new Error('reset'))
    flaky.mockResolvedValue(new Response(null, { status: 200 }))
    const sleep = vi.fn<(ms: number) => Promise<void>>(instant)
    const n = new WebhookNotifier({ url: 'https://bank.example/alerts', secret: SECRET, fetch: flaky, sleep, retries: 2 })
    expect(await n.notify(tx, blocked)).toBe(true)
    expect(flaky).toHaveBeenCalledTimes(3)
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([500, 1000])

    const rejecting = vi.fn(async () => new Response(null, { status: 400 }))
    const m = new WebhookNotifier({ url: 'https://bank.example/alerts', secret: SECRET, fetch: rejecting, sleep: instant })
    expect(await m.notify(tx, blocked)).toBe(false)
    expect(rejecting).toHaveBeenCalledTimes(1)
    expect(m.failed).toBe(1)
  })

  it('drops alerts instead of queueing forever when the receiver is stuck', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => {
      release = r
    })
    const fetch = vi.fn(async () => {
      await gate
      return new Response(null, { status: 200 })
    })
    const n = new WebhookNotifier({ url: 'https://bank.example/alerts', secret: SECRET, fetch, maxQueue: 1 })
    const first = n.notify(tx, blocked)
    expect(await n.notify(tx, blocked)).toBe(false)
    expect(n.dropped).toBe(1)
    release()
    expect(await first).toBe(true)
  })
})
