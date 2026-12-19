import { createHash, createHmac, randomBytes } from 'node:crypto'
import { decide } from '../engine/engine.js'
import { LruStore, SourceProfile, UserProfile } from './profile.js'
import { AUTH_RULES, isPasswordFailure, type AuthRule } from './rules.js'
import { IDENTITY_THRESHOLDS as T } from './thresholds.js'
import type { AuthAssessment, AuthEvent } from './types.js'

/** Longest window any rule looks back over; profiles are pruned to it. */
const WINDOW_MS = Math.max(T.passwordSpray.windowMin, T.bruteForce.windowMin, T.mfaFatigue.windowMin, T.kerberoasting.windowMin) * 60_000

export interface IdentityEngineOptions {
  rules?: readonly AuthRule[]
  now?: () => number
}

// Random per process: audit subjects are not reversible and not comparable across restarts
const SUBJECT_KEY = randomBytes(32)

/** Audit subject for an account: a keyed hash, so the audit log never holds a user name. */
export function auditSubject(user: string): string {
  return `usr_${createHmac('sha256', SUBJECT_KEY).update(user.toLowerCase()).digest('hex').slice(0, 12)}`
}

/** Short stable id of a network key (used only as a map key, never stored in the audit log). */
const keyOf = (s: string): string => createHash('sha256').update(s).digest('base64url').slice(0, 22)

/**
 * Scores authentication events one by one, explainably (more points = more risk). It keeps a small
 * in-memory profile per account and per source, bounded by LRU eviction. Defensive only: it reads events
 * that the bank's own identity systems already produced.
 */
export class IdentityEngine {
  private readonly users = new LruStore<UserProfile>(T.limits.maxUsers, () => new UserProfile())
  private readonly ips = new LruStore<SourceProfile>(T.limits.maxIps, () => new SourceProfile())
  private readonly asns = new LruStore<SourceProfile>(T.limits.maxAsns, () => new SourceProfile())
  private readonly rules: readonly AuthRule[]
  private readonly now: () => number

  constructor(options: IdentityEngineOptions = {}) {
    this.rules = options.rules ?? AUTH_RULES
    this.now = options.now ?? Date.now
  }

  assess(event: AuthEvent): AuthAssessment {
    const at = event.at ? Date.parse(event.at) : this.now()
    const userKey = event.user.toLowerCase()
    const user = this.users.get(userKey)
    const ip = this.ips.get(keyOf(event.sourceIp))
    const asn = event.asn === undefined ? undefined : this.asns.get(String(event.asn))
    user.prune(at, WINDOW_MS)
    ip.prune(at, WINDOW_MS)
    asn?.prune(at, WINDOW_MS)

    const ctx = { event, at, user, ip, asn }
    const hits = this.rules.flatMap((r) => {
      const hit = r.evaluate(ctx)
      return hit ? [hit] : []
    })
    hits.sort((a, b) => b.points - a.points)
    const score = Math.min(100, hits.reduce((sum, h) => sum + h.points, 0))
    const decision = decide(score)

    // Every attempt counts toward the attack windows, but only an approved success teaches the profile
    // what "normal" looks like: a sign-in waiting for review may be the attacker.
    if (isPasswordFailure(event)) {
      user.passwordFailures.push(at)
      ip.failures.push({ at, user: userKey })
      asn?.failures.push({ at, user: userKey })
    }
    if (event.mfa === 'failed') user.mfaDenied.push(at)
    if (event.spnRequested === true && event.authProtocol === 'kerberos') user.spnRequests.push(at)
    if (event.outcome === 'success' && decision === 'approve') {
      user.learnCountry(event.country)
      user.lastSuccess = { at, country: event.country }
      user.approvedSuccesses += 1
    }

    return { user: event.user, sourceIp: event.sourceIp, score, decision, hits, evaluatedAt: new Date(this.now()).toISOString() }
  }

  get trackedUsers(): number {
    return this.users.size
  }
}
