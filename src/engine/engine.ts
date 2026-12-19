import { MemoryProfileStore, type ProfileStore } from './profile.js'
import { accountSignals, isNearReporting, RULES, SUPERSEDED_BY, THRESHOLDS, type Rule } from './rules.js'
import type { Assessment, Decision, RuleHit, Transaction } from './types.js'

export interface EngineOptions {
  store?: ProfileStore
  /** Colones per US dollar, used to put every amount on the same scale. A function lets
   *  the rate follow the live exchange-rate feed without rebuilding the engine. */
  usdToCrc?: number | (() => number)
  rules?: readonly Rule[]
}

/** Read-only picture of a card's behavioural profile. */
export interface ProfileSnapshot {
  txCount: number
  typicalCrc: number
  knownCountries: string[]
  knownDevices: number
  lastCity: string | null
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
    const usdToCrc = this.usdToCrc()
    const amountCrc = tx.currency === 'USD' ? tx.amount * usdToCrc : tx.amount
    const profile = this.store.get(tx.cardId)
    profile.prune(at, WINDOW_MS)
    profile.pruneNearReporting(at, THRESHOLDS.structuring.windowHours * 3_600_000)

    profile.pruneSignals(at, THRESHOLDS.accountTakeover.windowMin * 60_000)

    const ctx = { tx, profile, at, amountCrc, usdToCrc }
    let hits: RuleHit[] = []
    for (const rule of this.rules) {
      const hit = rule.evaluate(ctx)
      if (hit) hits.push(hit)
    }
    // No double counting: when a combined rule fires, the simpler rules it already prices lose their own points
    const covered = new Set(hits.flatMap((h) => SUPERSEDED_BY[h.rule] ?? []))
    if (covered.size > 0) hits = hits.filter((h) => !covered.has(h.rule))
    hits.sort((a, b) => b.points - a.points)
    const score = Math.min(100, hits.reduce((sum, h) => sum + h.points, 0))
    const decision = decide(score)

    // Every attempt counts for velocity, but only approved payments teach the profile
    // what "normal" looks like: a payment waiting for an analyst may be the attacker.
    profile.recent.push({ at, amountCrc })
    const signal = accountSignals(ctx)
    if (signal.device || signal.place) profile.signals.push({ at, ...signal })
    if (isNearReporting(amountCrc, usdToCrc)) profile.nearReporting.push(at)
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

  /** Read-only view of a card's profile (does not create or mutate anything). */
  snapshot(cardId: string): ProfileSnapshot {
    const p = this.store.peek(cardId)
    return {
      txCount: p?.approvedCount ?? 0,
      typicalCrc: p && p.logAmount.count > 0 ? Math.round(Math.exp(p.logAmount.mean)) : 0,
      knownCountries: p ? [...p.countries] : [],
      knownDevices: p?.devices.size ?? 0,
      lastCity: p?.lastPresent?.city ?? null,
    }
  }

  get trackedCards(): number {
    return this.store.size()
  }
}
