import { z } from 'zod'

/** Public, keyless endpoint of Costa Rica's Ministerio de Hacienda (reference rate of the Banco Central). */
export const HACIENDA_USD_URL = 'https://api.hacienda.go.cr/indicadores/tc/dolar'

const HaciendaResponse = z.object({
  venta: z.object({ fecha: z.string(), valor: z.number() }),
  compra: z.object({ fecha: z.string(), valor: z.number() }),
})

export interface ExchangeRate {
  /** Colones per US dollar (selling rate). */
  rate: number
  source: 'hacienda' | 'fallback'
  /** Date the rate applies to, as published (YYYY-MM-DD), when known. */
  date: string | null
  fetchedAt: string | null
}

export interface ExchangeRateOptions {
  url?: string
  fallback?: number
  ttlMs?: number
  timeoutMs?: number
  fetch?: typeof fetch
  now?: () => number
}

/** Values outside this band are treated as a broken or tampered response, never used. */
const SANE_RANGE = { min: 200, max: 2000 } as const

/**
 * Keeps the official USD -> CRC rate fresh. The fraud engine never waits on the network:
 * it always reads the last good value, and an outage simply keeps the previous rate
 * (or the configured fallback) in place.
 */
export class ExchangeRateProvider {
  private value: ExchangeRate
  private readonly url: string
  private readonly ttlMs: number
  private readonly timeoutMs: number
  private readonly fetchFn: typeof fetch
  private readonly now: () => number
  private lastAttempt = 0
  private inFlight: Promise<ExchangeRate> | null = null

  constructor(options: ExchangeRateOptions = {}) {
    this.url = options.url ?? HACIENDA_USD_URL
    this.ttlMs = options.ttlMs ?? 60 * 60_000
    this.timeoutMs = options.timeoutMs ?? 3_000
    this.fetchFn = options.fetch ?? fetch
    this.now = options.now ?? Date.now
    this.value = { rate: options.fallback ?? 450, source: 'fallback', date: null, fetchedAt: null }
  }

  get current(): ExchangeRate {
    return this.value
  }

  /** Synchronous accessor for the engine. Triggers a background refresh when stale. */
  readonly rate = (): number => {
    if (this.isStale()) void this.refresh()
    return this.value.rate
  }

  isStale(): boolean {
    return this.now() - this.lastAttempt >= this.ttlMs
  }

  /** Fetches the rate once; concurrent callers share the same request. Never throws. */
  refresh(): Promise<ExchangeRate> {
    if (this.inFlight) return this.inFlight
    this.lastAttempt = this.now()
    this.inFlight = this.load().finally(() => {
      this.inFlight = null
    })
    return this.inFlight
  }

  private async load(): Promise<ExchangeRate> {
    try {
      const res = await this.fetchFn(this.url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const body = HaciendaResponse.parse(await res.json())
      const rate = body.venta.valor
      if (!(rate >= SANE_RANGE.min && rate <= SANE_RANGE.max)) throw new Error(`rate out of range: ${rate}`)
      this.value = { rate, source: 'hacienda', date: body.venta.fecha, fetchedAt: new Date(this.now()).toISOString() }
      console.info(JSON.stringify({ event: 'exchange_rate_updated', rate, date: body.venta.fecha }))
    } catch (error) {
      console.warn(JSON.stringify({ event: 'exchange_rate_unavailable', reason: (error as Error).message, keeping: this.value.rate }))
    }
    return this.value
  }
}
