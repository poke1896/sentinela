import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Assessment, Transaction } from '../engine/types.js'

export type WebhookFormat = 'json' | 'slack'

export interface WebhookOptions {
  url: string
  /** Shared secret for the HMAC signature. Required for the json format. */
  secret?: string
  format?: WebhookFormat
  timeoutMs?: number
  retries?: number
  /** Upper bound on queued deliveries, so a slow receiver cannot exhaust memory. */
  maxQueue?: number
  fetch?: typeof fetch
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

export const SIGNATURE_HEADER = 'x-sentinela-signature'
export const TIMESTAMP_HEADER = 'x-sentinela-timestamp'

/** Signs `${timestamp}.${body}` with HMAC-SHA256, the scheme used by Stripe and GitHub webhooks. */
export function sign(secret: string, timestamp: string, body: string): string {
  return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`
}

/**
 * Receiver-side check, exported so the bank's system can verify an alert came from
 * Sentinela: constant-time comparison plus a freshness window against replays.
 */
export function verify(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
): boolean {
  const ts = Number(timestamp)
  if (!Number.isInteger(ts) || Math.abs(nowSeconds - ts) > toleranceSeconds) return false
  const expected = Buffer.from(sign(secret, timestamp, body))
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

const mask = (cardId: string) => `…${cardId.slice(-4)}`

export function alertPayload(tx: Transaction, a: Assessment): Record<string, unknown> {
  return {
    event: `transaction.${a.decision === 'block' ? 'blocked' : 'review'}`,
    transactionId: a.transactionId,
    card: mask(tx.cardId),
    amount: tx.amount,
    currency: tx.currency,
    amountCrc: a.amountCrc,
    merchant: tx.merchant.name,
    country: tx.country,
    score: a.score,
    decision: a.decision,
    reasons: a.hits.map((h) => h.reason),
    evaluatedAt: a.evaluatedAt,
  }
}

function slackText(tx: Transaction, a: Assessment): string {
  const icon = a.decision === 'block' ? ':no_entry:' : ':warning:'
  const verb = a.decision === 'block' ? 'Transacción bloqueada' : 'Transacción en revisión'
  const amount = `${tx.currency === 'USD' ? 'US$' : '₡'}${tx.amount.toLocaleString('es-CR')}`
  const reasons = a.hits.map((h) => `• ${h.reason}`).join('\n')
  return `${icon} *${verb}* (puntaje ${a.score}/100)\nTarjeta ${mask(tx.cardId)} · ${amount} · ${tx.merchant.name} (${tx.country})\n${reasons}`
}

/**
 * Pushes fraud alerts to another system (case management, Slack, Teams...). Delivery is
 * asynchronous and never slows down the authorisation path; failures are retried with
 * exponential backoff and then logged.
 */
export class WebhookNotifier {
  private readonly url: URL
  private readonly options: Required<Pick<WebhookOptions, 'format' | 'timeoutMs' | 'retries' | 'maxQueue'>> & WebhookOptions
  private readonly fetchFn: typeof fetch
  private readonly sleep: (ms: number) => Promise<void>
  private pending = 0
  delivered = 0
  failed = 0
  dropped = 0

  constructor(options: WebhookOptions) {
    const url = new URL(options.url)
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
      throw new Error('ALERT_WEBHOOK_URL must use https')
    }
    const format = options.format ?? 'json'
    if (format === 'json' && (!options.secret || options.secret.length < 16)) {
      throw new Error('ALERT_WEBHOOK_SECRET (16+ characters) is required to sign json alerts')
    }
    this.url = url
    this.options = { timeoutMs: 3_000, retries: 2, maxQueue: 100, ...options, format }
    this.fetchFn = options.fetch ?? fetch
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  }

  /** Fire-and-forget. Returns the delivery promise for tests and graceful shutdown. */
  notify(tx: Transaction, a: Assessment): Promise<boolean> {
    if (a.decision === 'approve') return Promise.resolve(false)
    if (this.pending >= this.options.maxQueue) {
      this.dropped += 1
      console.warn(JSON.stringify({ event: 'webhook_dropped', transactionId: a.transactionId }))
      return Promise.resolve(false)
    }
    this.pending += 1
    return this.deliver(tx, a).finally(() => {
      this.pending -= 1
    })
  }

  private async deliver(tx: Transaction, a: Assessment): Promise<boolean> {
    const body = JSON.stringify(this.options.format === 'slack' ? { text: slackText(tx, a) } : alertPayload(tx, a))
    const now = this.options.now ?? Date.now
    for (let attempt = 0; attempt <= this.options.retries; attempt++) {
      if (attempt > 0) await this.sleep(500 * 2 ** (attempt - 1))
      const headers = new Headers({ 'content-type': 'application/json', 'user-agent': 'sentinela-webhook/1' })
      if (this.options.secret) {
        const timestamp = String(Math.floor(now() / 1000))
        headers.set(TIMESTAMP_HEADER, timestamp)
        headers.set(SIGNATURE_HEADER, sign(this.options.secret, timestamp, body))
      }
      try {
        const res = await this.fetchFn(this.url, {
          method: 'POST',
          headers,
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(this.options.timeoutMs),
        })
        if (res.ok) {
          this.delivered += 1
          return true
        }
        // 4xx (except 429) means the receiver rejected it: retrying will not help
        if (res.status < 500 && res.status !== 429) break
      } catch {
        // network error or timeout: retry
      }
    }
    this.failed += 1
    console.warn(JSON.stringify({ event: 'webhook_failed', transactionId: a.transactionId }))
    return false
  }
}
