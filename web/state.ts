import type { Case, Decision, Evaluation, Fx, LiveTx, RulesResponse, StreamStatus, Tx } from './types.js'

export const MAX_TXS = 500
export const BUCKET_MS = 5_000
export const BUCKETS = 36
export const SPARK_POINTS = 60
const MAX_CASES = 300

export interface Bucket {
  t: number
  approve: number
  review: number
  block: number
}

export const S = {
  seq: 0,
  /** Newest first. */
  txs: [] as Tx[],
  total: 0,
  counts: { approve: 0, review: 0, block: 0 } as Record<Decision, number>,
  blockedCrc: 0,
  scoreHist: new Array<number>(20).fill(0),
  ruleHits: new Map<string, number>(),
  latencies: [] as number[],
  buckets: [] as Bucket[],
  spark: { total: [] as number[], approval: [] as number[], open: [] as number[], blocked: [] as number[], latency: [] as number[] },
  /** Newest first. */
  cases: [] as Case[],
  rules: null as RulesResponse | null | 'error',
  evaluation: null as Evaluation | null | 'error',
  fx: null as Fx | null | 'offline',
  status: 'connecting' as StreamStatus,
  paused: false,
  rate: 8,
}

export const openCases = (): Case[] => S.cases.filter((c) => c.resolution === null)
export const resolvedCases = (): Case[] => S.cases.filter((c) => c.resolution !== null)

export function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? (sorted.at(mid) ?? 0) : ((sorted.at(mid - 1) ?? 0) + (sorted.at(mid) ?? 0)) / 2
}

export const approvalRate = (): number => (S.total === 0 ? 0 : S.counts.approve / S.total)

/** Registers a transaction from the stream. DOM work is deferred to the renderer. */
export function ingest(raw: LiveTx): Tx {
  const tx: Tx = { ...raw, seq: ++S.seq, receivedAt: Date.now() }
  S.txs.unshift(tx)
  if (S.txs.length > MAX_TXS) S.txs.length = MAX_TXS
  S.total += 1
  if (tx.decision === 'approve') S.counts.approve += 1
  else if (tx.decision === 'review') S.counts.review += 1
  else S.counts.block += 1
  if (tx.decision === 'block') S.blockedCrc += tx.amountCrc
  const bin = Math.min(19, Math.max(0, Math.floor(tx.score / 5)))
  S.scoreHist = S.scoreHist.with(bin, (S.scoreHist.at(bin) ?? 0) + 1)
  for (const h of tx.hits) S.ruleHits.set(h.rule, (S.ruleHits.get(h.rule) ?? 0) + 1)
  S.latencies.push(tx.latencyMicros)
  if (S.latencies.length > MAX_TXS) S.latencies.shift()

  const t = Math.floor(tx.receivedAt / BUCKET_MS) * BUCKET_MS
  let bucket = S.buckets[S.buckets.length - 1]
  if (bucket?.t !== t) {
    bucket = { t, approve: 0, review: 0, block: 0 }
    S.buckets.push(bucket)
    if (S.buckets.length > BUCKETS + 2) S.buckets.shift()
  }
  if (tx.decision === 'approve') bucket.approve += 1
  else if (tx.decision === 'review') bucket.review += 1
  else bucket.block += 1

  if (tx.decision === 'review') {
    S.cases.unshift({ tx, openedAt: tx.receivedAt, resolution: null })
    if (S.cases.length > MAX_CASES) S.cases.length = MAX_CASES
  }
  return tx
}

export function resolveCase(id: string, verdict: 'fraud' | 'legit'): boolean {
  const found = S.cases.find((c) => c.tx.id === id && c.resolution === null)
  if (!found) return false
  found.resolution = { verdict, at: Date.now() }
  return true
}

export const findCase = (id: string): Case | undefined => S.cases.find((c) => c.tx.id === id)

export function analystStats(): { resolved: number; agreed: number; open: number } {
  const done = resolvedCases()
  const agreed = done.filter((c) => (c.resolution?.verdict === 'fraud') === c.tx.truth.fraud).length
  return { resolved: done.length, agreed, open: S.cases.length - done.length }
}

function push(series: number[], value: number): void {
  series.push(value)
  if (series.length > SPARK_POINTS) series.shift()
}

/** Called once per second to feed the KPI sparklines. */
export function sample(): void {
  push(S.spark.total, S.total)
  push(S.spark.approval, approvalRate() * 100)
  push(S.spark.open, openCases().length)
  push(S.spark.blocked, S.blockedCrc)
  push(S.spark.latency, median(S.latencies))
}
