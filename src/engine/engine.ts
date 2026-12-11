import { MemoryProfileStore, type ProfileStore } from './profile.js'
import { RULES, THRESHOLDS, type Rule } from './rules.js'
import type { Assessment, Decision, RuleHit, Transaction } from './types.js'

export interface EngineOptions {
  store?: ProfileStore
  /** Colones per US dollar, used to put every amount on the same scale. A function lets
   *  the rate follow the live exchange-rate feed without rebuilding the engine. */
  usdToCrc?: number | (() => number)
  rules?: readonly Rule[]
}

const WINDOW_MS = 30 * 60_000

export function decide(score: number): Decision {
  if (score >= THRESHOLDS.block) return 'block'
  if (score >= THRESHOLDS.review) return 'review'
  return 'approve'
}

/**
 * Scores card transactions in real time. Every rule is explainable: the analyst sees
 * exactly why a payment was stopped, which matters for disputes and regulators.
 */
export class FraudEngine {
  private readonly store: ProfileStore
  private readonly usdToCrc: () => number
  private readonly rules: readonly Rule[]

  constructor(options: EngineOptions = {}) {
    this.store = options.store ?? new MemoryProfileStore()
    const rate = options.usdToCrc ?? 450
    this.usdToCrc = typeof rate === 'function' ? rate : () => rate
    this.rules = options.rules ?? RULES
  }

  assess(tx: Transaction): Assessment {
    const at = Date.parse(tx.timestamp)
    const amountCrc = tx.currency === 'USD' ? tx.amount * this.usdToCrc() : tx.amount
    const profile = this.store.get(tx.cardId)
    profile.prune(at, WINDOW_MS)

    const ctx = { tx, profile, at, amountCrc }
    const hits: RuleHit[] = []
    for (const rule of this.rules) {
      const hit = rule.evaluate(ctx)
      if (hit) hits.push(hit)
    }
    hits.sort((a, b) => b.points - a.points)
    const score = Math.min(100, hits.reduce((sum, h) => sum + h.points, 0))
    const decision = decide(score)

    // Every attempt counts for velocity, but only approved payments teach the profile
    // what "normal" looks like: a payment waiting for an analyst may be the attacker.
    profile.recent.push({ at, amountCrc })
    if (decision === 'approve') {
      profile.logAmount.push(Math.log(amountCrc))
      profile.countries.add(tx.country)
      if (tx.deviceId) profile.devices.add(tx.deviceId)
      if (tx.location && tx.channel !== 'ecommerce') {
        profile.lastPresent = { at, lat: tx.location.lat, lon: tx.location.lon, city: tx.location.city }
      }
      profile.approvedCount += 1
    }

    return {
      transactionId: tx.id,
      cardId: tx.cardId,
      score,
      decision,
      hits,
      amountCrc: Math.round(amountCrc * 100) / 100,
      evaluatedAt: new Date().toISOString(),
    }
  }

  get trackedCards(): number {
    return this.store.size()
  }
}
