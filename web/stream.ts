import { ingest, S } from './state.js'
import type { Evaluation, Fx, LiveTx, RulesResponse, StreamStatus } from './types.js'

let source: EventSource | null = null
let seed = Math.floor(Math.random() * 900_000) + 1
let retry = 0
interface Hooks {
  onTx(): void
  onStatus(): void
}
let hooks: Hooks = { onTx: () => undefined, onStatus: () => undefined }

function setStatus(status: StreamStatus): void {
  if (S.status === status) return
  S.status = status
  hooks.onStatus()
}

function connect(): void {
  source?.close()
  window.clearTimeout(retry)
  const es = new EventSource(`/v1/stream?seed=${seed}&rate=${S.rate}`)
  source = es
  es.addEventListener('open', () => setStatus('live'))
  es.addEventListener('tx', (e) => {
    ingest(JSON.parse((e as MessageEvent<string>).data) as LiveTx)
    hooks.onTx()
  })
  // Each stream lasts about 50 seconds (friendly to serverless hosting); then a new simulated day begins.
  es.addEventListener('end', (e) => {
    seed = (JSON.parse((e as MessageEvent<string>).data) as { nextSeed: number }).nextSeed
    if (!S.paused) connect()
  })
  es.addEventListener('error', () => {
    if (S.paused || source !== es) return
    setStatus('reconnecting')
    if (es.readyState === EventSource.CLOSED) {
      retry = window.setTimeout(() => {
        if (!S.paused) connect()
      }, 3000)
    }
  })
}

export function startStream(h: Hooks): void {
  hooks = h
  connect()
}

export function setRate(rate: number): void {
  S.rate = rate
  if (!S.paused) connect()
}

export function togglePause(): void {
  S.paused = !S.paused
  if (S.paused) {
    source?.close()
    window.clearTimeout(retry)
    setStatus('paused')
  } else {
    seed += 1
    setStatus('connecting')
    connect()
  }
  hooks.onStatus()
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(String(res.status))
  return (await res.json()) as T
}

/** Loads reference data once; each loader reports when it finishes. */
export function loadReference(done: () => void): void {
  getJson<Fx>('/v1/exchange-rate').then(
    (v) => {
      S.fx = v
      done()
    },
    () => {
      S.fx = 'offline'
      done()
    },
  )
  getJson<RulesResponse>('/v1/rules').then(
    (v) => {
      S.rules = v
      done()
    },
    () => {
      S.rules = 'error'
      done()
    },
  )
  getJson<Evaluation>('/v1/evaluation').then(
    (v) => {
      S.evaluation = v
      done()
    },
    () => {
      S.evaluation = 'error'
      done()
    },
  )
}
