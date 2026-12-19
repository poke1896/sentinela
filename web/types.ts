export type Decision = 'approve' | 'review' | 'block'
export type Channel = 'pos' | 'atm' | 'ecommerce'
export type Lang = 'es' | 'en'
export type Route = 'overview' | 'transactions' | 'queue' | 'rules' | 'performance' | 'api' | 'credit' | 'security' | 'identity'
export type StreamStatus = 'connecting' | 'live' | 'reconnecting' | 'paused'

export interface CardProfile {
  txCount: number
  typicalCrc: number
  knownCountries: string[]
  knownDevices: number
  lastCity: string | null
}

/** Exact shape of the `tx` server-sent event. */
export interface LiveTx {
  id: string
  at: string
  card: string
  merchant: string
  city: string | null
  country: string
  channel: Channel
  amountCrc: number
  amount: number
  currency: 'CRC' | 'USD'
  mcc: string
  score: number
  decision: Decision
  reasons: string[]
  reasonsEn: string[]
  hits: { rule: string; points: number }[]
  profile: CardProfile
  latencyMicros: number
  truth: { fraud: boolean; scenario: string | null }
}

/** A stream event plus client-side bookkeeping. */
export interface Tx extends LiveTx {
  seq: number
  receivedAt: number
}

export interface Confusion {
  tp: number
  fp: number
  tn: number
  fn: number
}

export interface Evaluation {
  seed: number
  transactions: number
  frauds: number
  flagged: Confusion & { precision: number; recall: number; f1: number; falsePositiveRate: number }
  blocked: Confusion & { precision: number; recall: number }
  byScenario: Record<string, { attempts: number; caught: number; recall: number; attacks: number; attacksStopped: number; attackRate: number }>
  attacks: { total: number; stopped: number; rate: number }
  money: { fraudCrc: number; stoppedCrc: number; rate: number }
  latencyMicros: { p50: number; p99: number }
  byRule: Record<string, { hits: number; hitsOnFraud: number; precision: number }>
  scoreHistogram: { legit: number; fraud: number }[]
  thresholds: { review: number; block: number }
}

export interface RulesResponse {
  thresholds: { review: number; block: number }
  rules: { id: string; description: string; descriptionEn?: string }[]
}

export interface Case {
  tx: Tx
  openedAt: number
  resolution: null | { verdict: 'fraud' | 'legit'; at: number }
}

export interface Fx {
  rate: number
  source: string
}

/** Summary of the latest pentest run, injected at build time by scripts/build-web.ts (null when no report exists). */
export interface PentestSummary {
  generatedAt: string
  total: number
  passed: number
  failed: number
  categories: { category: string; total: number; passed: number }[]
}
