import { FraudEngine } from '../engine/engine.js'
import { RULES, THRESHOLDS } from '../engine/rules.js'
import type { RuleId } from '../engine/types.js'
import { SCENARIOS, Simulator, type Scenario } from './simulator.js'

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
  /** Positive = review or block (a human or the engine stopped it). */
  flagged: Confusion & { precision: number; recall: number; f1: number; falsePositiveRate: number }
  /** Positive = block only (stopped automatically, no human involved). */
  blocked: Confusion & { precision: number; recall: number }
  byScenario: Record<Scenario, { attempts: number; caught: number; recall: number; attacks: number; attacksStopped: number; attackRate: number }>
  /** An attack counts as stopped when at least one of its transactions was flagged. */
  attacks: { total: number; stopped: number; rate: number }
  /** Share of the fraudulent money that was flagged before it left the bank. */
  money: { fraudCrc: number; stoppedCrc: number; rate: number }
  latencyMicros: { p50: number; p99: number }
  /** Per rule: how often it fired and how often that was on a fraudulent transaction. */
  byRule: Record<string, { hits: number; hitsOnFraud: number; precision: number }>
  /** 20 buckets of 5 points (0-4, 5-9, ..., 95-100). */
  scoreHistogram: { legit: number; fraud: number }[]
  thresholds: { review: number; block: number }
}

const ratio = (a: number, b: number) => (b === 0 ? 0 : Math.round((a / b) * 1000) / 1000)

function confusion(rows: { fraud: boolean; positive: boolean }[]): Confusion {
  const c = { tp: 0, fp: 0, tn: 0, fn: 0 }
  for (const r of rows) {
    if (r.fraud && r.positive) c.tp++
    else if (!r.fraud && r.positive) c.fp++
    else if (!r.fraud) c.tn++
    else c.fn++
  }
  return c
}

/**
 * Replays a simulated stream through a fresh engine and compares each decision with
 * the ground truth. This is how a rule change is judged before it reaches production.
 */
export function evaluate(seed = 2026, transactions = 50_000): Evaluation {
  const sim = new Simulator({ seed })
  const engine = new FraudEngine()
  const rows: { fraud: boolean; scenario: Scenario | null; attackId: number | null; amountCrc: number; decision: string; score: number; rules: RuleId[] }[] = []
  const timings: number[] = []

  for (let i = 0; i < transactions; i++) {
    const ev = sim.next()
    const t = performance.now()
    const a = engine.assess(ev.tx)
    timings.push((performance.now() - t) * 1000)
    rows.push({ fraud: ev.fraud, scenario: ev.scenario, attackId: ev.attackId, amountCrc: a.amountCrc, decision: a.decision, score: a.score, rules: a.hits.map((h) => h.rule) })
  }

  const flagged = confusion(rows.map((r) => ({ fraud: r.fraud, positive: r.decision !== 'approve' })))
  const blocked = confusion(rows.map((r) => ({ fraud: r.fraud, positive: r.decision === 'block' })))
  const fPrecision = ratio(flagged.tp, flagged.tp + flagged.fp)
  const fRecall = ratio(flagged.tp, flagged.tp + flagged.fn)

  const byScenario = Object.fromEntries(
    SCENARIOS.map((s) => {
      const attempts = rows.filter((r) => r.scenario === s)
      const caught = attempts.filter((r) => r.decision !== 'approve').length
      const ids = new Set(attempts.map((r) => r.attackId))
      const stopped = new Set(attempts.filter((r) => r.decision !== 'approve').map((r) => r.attackId))
      return [
        s,
        {
          attempts: attempts.length,
          caught,
          recall: ratio(caught, attempts.length),
          attacks: ids.size,
          attacksStopped: stopped.size,
          attackRate: ratio(stopped.size, ids.size),
        },
      ]
    }),
  ) as Evaluation['byScenario']

  const attackIds = new Set<number>()
  const stoppedIds = new Set<number>()
  let fraudCrc = 0
  let stoppedCrc = 0
  for (const r of rows) {
    if (r.attackId === null) continue
    attackIds.add(r.attackId)
    fraudCrc += r.amountCrc
    if (r.decision !== 'approve') {
      stoppedIds.add(r.attackId)
      stoppedCrc += r.amountCrc
    }
  }

  const ruleStats = new Map(RULES.map((r) => [r.id as string, { hits: 0, hitsOnFraud: 0, precision: 0 }]))
  const scoreHistogram = Array.from({ length: 20 }, () => ({ legit: 0, fraud: 0 }))
  for (const r of rows) {
    for (const id of r.rules) {
      const entry = ruleStats.get(id)
      if (!entry) continue
      entry.hits++
      if (r.fraud) entry.hitsOnFraud++
    }
    const bucket = scoreHistogram[Math.min(19, Math.floor(r.score / 5))]
    if (bucket) bucket[r.fraud ? 'fraud' : 'legit']++
  }
  for (const e of ruleStats.values()) e.precision = ratio(e.hitsOnFraud, e.hits)
  const byRule: Evaluation['byRule'] = Object.fromEntries(ruleStats)

  timings.sort((a, b) => a - b)
  const pct = (p: number) => Math.round((timings[Math.floor((timings.length - 1) * p)] ?? 0) * 10) / 10

  return {
    seed,
    transactions,
    frauds: rows.filter((r) => r.fraud).length,
    flagged: {
      ...flagged,
      precision: fPrecision,
      recall: fRecall,
      f1: ratio(2 * fPrecision * fRecall, fPrecision + fRecall),
      falsePositiveRate: ratio(flagged.fp, flagged.fp + flagged.tn),
    },
    blocked: {
      ...blocked,
      precision: ratio(blocked.tp, blocked.tp + blocked.fp),
      recall: ratio(blocked.tp, blocked.tp + blocked.fn),
    },
    byScenario,
    attacks: { total: attackIds.size, stopped: stoppedIds.size, rate: ratio(stoppedIds.size, attackIds.size) },
    money: { fraudCrc: Math.round(fraudCrc), stoppedCrc: Math.round(stoppedCrc), rate: ratio(stoppedCrc, fraudCrc) },
    latencyMicros: { p50: pct(0.5), p99: pct(0.99) },
    byRule,
    scoreHistogram,
    thresholds: { review: THRESHOLDS.review, block: THRESHOLDS.block },
  }
}
