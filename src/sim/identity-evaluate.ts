import { IdentityEngine } from '../identity/engine.js'
import { AUTH_RULES } from '../identity/rules.js'
import type { AuthRuleId } from '../identity/types.js'
import { THRESHOLDS } from '../engine/rules.js'
import { AUTH_SCENARIOS, generateAuthTraffic, type AuthScenario } from './identity.js'

/** The scenario each rule is meant to catch, to report a per-rule recall on its own attack. */
export const RULE_SCENARIO: Readonly<Record<AuthRuleId, AuthScenario>> = {
  password_spray: 'password_spray',
  brute_force: 'brute_force',
  mfa_fatigue: 'mfa_fatigue',
  impossible_travel_login: 'impossible_travel',
  kerberoasting_signal: 'kerberoasting',
  ntlm_downgrade: 'ntlm_downgrade',
  new_country_privileged: 'new_country_privileged',
  service_account_interactive: 'service_account_interactive',
}

interface Confusion {
  tp: number
  fp: number
  tn: number
  fn: number
}

export interface IdentityEvaluation {
  seed: number
  events: number
  attackEvents: number
  /** Positive = review or block. */
  flagged: Confusion & { precision: number; recall: number; falsePositiveRate: number }
  /** Positive = block only. */
  blocked: Confusion & { precision: number; recall: number }
  byScenario: Record<AuthScenario, { events: number; caught: number; recall: number; attacks: number; attacksStopped: number; attackRate: number }>
  attacks: { total: number; stopped: number; rate: number }
  /** Per rule: how often it fired, how often on an attack, and how many attacks of its own scenario it contributed to. */
  byRule: Record<string, { scenario: AuthScenario; hits: number; hitsOnAttack: number; precision: number; attacks: number; attacksDetected: number; attackRecall: number }>
  thresholds: { review: number; block: number }
}

const ratio = (a: number, b: number) => (b === 0 ? 0 : Math.round((a / b) * 1000) / 1000)

function confusion(rows: { attack: boolean; positive: boolean }[]): Confusion {
  const c = { tp: 0, fp: 0, tn: 0, fn: 0 }
  for (const r of rows) {
    if (r.attack && r.positive) c.tp++
    else if (!r.attack && r.positive) c.fp++
    else if (!r.attack) c.tn++
    else c.fn++
  }
  return c
}

/** Replays labelled authentication traffic through a fresh engine and compares every decision with the ground truth. */
export function evaluateIdentity(seed = 2026, options: { users?: number; days?: number } = {}): IdentityEvaluation {
  const traffic = generateAuthTraffic({ seed, ...options })
  const engine = new IdentityEngine()
  const rows = traffic.map((t) => {
    const a = engine.assess(t.event)
    return { ...t, decision: a.decision, rules: a.hits.map((h) => h.rule) }
  })

  const flagged = confusion(rows.map((r) => ({ attack: r.attack, positive: r.decision !== 'approve' })))
  const blocked = confusion(rows.map((r) => ({ attack: r.attack, positive: r.decision === 'block' })))
  const fPrecision = ratio(flagged.tp, flagged.tp + flagged.fp)

  const byScenario = Object.fromEntries(
    AUTH_SCENARIOS.map((s) => {
      const mine = rows.filter((r) => r.scenario === s)
      const caught = mine.filter((r) => r.decision !== 'approve')
      const ids = new Set(mine.map((r) => r.attackId))
      const stopped = new Set(caught.map((r) => r.attackId))
      return [s, { events: mine.length, caught: caught.length, recall: ratio(caught.length, mine.length), attacks: ids.size, attacksStopped: stopped.size, attackRate: ratio(stopped.size, ids.size) }]
    }),
  ) as IdentityEvaluation['byScenario']

  const allAttacks = new Set(rows.flatMap((r) => (r.attackId === null ? [] : [r.attackId])))
  const stoppedAttacks = new Set(rows.flatMap((r) => (r.attackId !== null && r.decision !== 'approve' ? [r.attackId] : [])))

  const byRule: IdentityEvaluation['byRule'] = {}
  for (const rule of AUTH_RULES) {
    const scenario = RULE_SCENARIO[rule.id]
    const fired = rows.filter((r) => r.rules.includes(rule.id))
    const ownAttacks = new Set(rows.filter((r) => r.scenario === scenario).map((r) => r.attackId))
    const detected = new Set(fired.filter((r) => r.scenario === scenario).map((r) => r.attackId))
    byRule[rule.id] = {
      scenario,
      hits: fired.length,
      hitsOnAttack: fired.filter((r) => r.attack).length,
      precision: ratio(fired.filter((r) => r.attack).length, fired.length),
      attacks: ownAttacks.size,
      attacksDetected: detected.size,
      attackRecall: ratio(detected.size, ownAttacks.size),
    }
  }

  return {
    seed,
    events: rows.length,
    attackEvents: rows.filter((r) => r.attack).length,
    flagged: { ...flagged, precision: fPrecision, recall: ratio(flagged.tp, flagged.tp + flagged.fn), falsePositiveRate: ratio(flagged.fp, flagged.fp + flagged.tn) },
    blocked: { ...blocked, precision: ratio(blocked.tp, blocked.tp + blocked.fp), recall: ratio(blocked.tp, blocked.tp + blocked.fn) },
    byScenario,
    attacks: { total: allAttacks.size, stopped: stoppedAttacks.size, rate: ratio(stoppedAttacks.size, allAttacks.size) },
    byRule,
    thresholds: { review: THRESHOLDS.review, block: THRESHOLDS.block },
  }
}
