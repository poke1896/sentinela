import { haversineKm } from '../engine/geo.js'
import { COUNTRY_CENTROIDS } from '../identity/countries.js'
import type { AuthEvent } from '../identity/types.js'
import { Random } from './random.js'

/**
 * Labelled authentication traffic for the identity engine: ordinary sign-ins, honest noise (typos, a denied MFA
 * push, real flights, an office behind one address, a legacy service account) and eight injected attack
 * behaviours. Everything is synthetic and generated locally; nothing here talks to any network.
 */
export const AUTH_SCENARIOS = [
  'password_spray',
  'brute_force',
  'mfa_fatigue',
  'impossible_travel',
  'kerberoasting',
  'ntlm_downgrade',
  'new_country_privileged',
  'service_account_interactive',
] as const
export type AuthScenario = (typeof AUTH_SCENARIOS)[number]

export const AUTH_NOISE = ['typo', 'denied_push', 'real_travel', 'office_nat', 'normal_ticket', 'traveling_admin', 'legacy_ntlm_service'] as const
export type AuthNoise = (typeof AUTH_NOISE)[number]

export interface AuthSimEvent {
  event: AuthEvent & { at: string }
  /** Ground truth, known only because the data is simulated. */
  attack: boolean
  scenario: AuthScenario | null
  /** Groups the events of one attack, to measure attacks stopped (not only events). */
  attackId: number | null
  /** Which kind of honest noise this event belongs to, when it is legitimate and unusual. */
  noise: AuthNoise | null
}

export interface AuthSimOptions {
  seed?: number
  users?: number
  serviceAccounts?: number
  /** Day 0 only builds history; attacks are injected on the later days. */
  days?: number
  /** Simulated start (epoch ms). */
  start?: number
}

interface Account {
  name: string
  ip: string
  asn: number
  privileged: boolean
  service: boolean
  legacyNtlm: boolean
}

const MIN = 60_000
const HOUR = 3_600_000
const DAY = 24 * HOUR
const ATTACK_ORIGINS = ['NG', 'RO', 'VN', 'RU', 'CN', 'BR'] as const
const TRAVEL_DESTINATIONS = ['US', 'MX', 'ES', 'CO', 'PA'] as const
const HOME_POINT = COUNTRY_CENTROIDS['CR'] ?? { lat: 0, lon: 0 }
const CENTROIDS = new Map(Object.entries(COUNTRY_CENTROIDS))
const TRAVEL_POINTS = new Map(TRAVEL_DESTINATIONS.map((c) => [c as string, CENTROIDS.get(c) ?? HOME_POINT]))
const ATTACKER_ASNS = [64601, 64602, 64603, 64604] as const

export function generateAuthTraffic(options: AuthSimOptions = {}): AuthSimEvent[] {
  const rng = new Random(options.seed ?? 2026)
  const start = options.start ?? Date.parse('2026-12-01T06:00:00-06:00')
  const days = options.days ?? 4
  const out: { at: number; ev: AuthSimEvent }[] = []
  let attackSeq = 0

  const emit = (at: number, base: Omit<AuthEvent, 'at' | 'country'> & { country?: string }, truth: Partial<Pick<AuthSimEvent, 'attack' | 'scenario' | 'attackId' | 'noise'>> = {}) => {
    const event = { country: 'CR', ...base, at: new Date(at).toISOString() } as AuthSimEvent['event']
    out.push({ at, ev: { event, attack: false, scenario: null, attackId: null, noise: null, ...truth } })
  }

  const ip = (): string => `10.${rng.int(0, 255)}.${rng.int(0, 255)}.${rng.int(1, 254)}`
  const attackerIp = (): string => `${rng.pick(['203.0.113', '198.51.100', '192.0.2'])}.${rng.int(1, 254)}`

  const total = options.users ?? 300
  const accounts: Account[] = Array.from({ length: total }, (_, i) => ({
    name: `u${String(i + 1).padStart(4, '0')}`,
    ip: ip(),
    asn: 64512,
    privileged: i % 20 === 0,
    service: false,
    legacyNtlm: false,
  }))
  const services: Account[] = Array.from({ length: options.serviceAccounts ?? 20 }, (_, i) => ({
    name: `svc_app${String(i + 1).padStart(2, '0')}`,
    ip: ip(),
    asn: 64512,
    privileged: false,
    service: true,
    legacyNtlm: i === 0,
  }))
  const people = accounts.filter((a) => !a.privileged)
  const admins = accounts.filter((a) => a.privileged)
  const modernServices = services.filter((s) => !s.legacyNtlm)

  const mfaFor = (a: Account) => (a.service ? ('none' as const) : ('passed' as const))
  const normal = (a: Account, at: number, extra: Partial<Omit<AuthEvent, 'at'>> = {}, truth: Parameters<typeof emit>[2] = {}) =>
    emit(at, { user: a.name, sourceIp: a.ip, asn: a.asn, outcome: 'success', mfa: mfaFor(a), newDevice: false, privileged: a.privileged, serviceAccount: a.service, authProtocol: rng.pick(['password', 'oauth', 'kerberos'] as const), ...extra }, truth)
  const workTime = (dayStart: number) => dayStart + rng.int(0, 11 * 60) * MIN
  const shuffle = <T>(items: readonly T[]): T[] =>
    items
      .map((item) => ({ k: rng.next(), item }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.item)

  for (let d = 0; d < days; d++) {
    const dayStart = start + d * DAY

    // ---- ordinary traffic
    for (const a of accounts) for (let n = rng.int(2, 4); n > 0; n--) normal(a, workTime(dayStart))
    for (const s of services) {
      for (let h = 0; h < 24; h += s.legacyNtlm ? 6 : 2) {
        const at = dayStart + h * HOUR + rng.int(0, 59) * MIN
        // A legacy service account still authenticates with NTLM: legitimate, but exactly what the rule asks about
        if (s.legacyNtlm) normal(s, at, { authProtocol: 'ntlm' }, { noise: 'legacy_ntlm_service' })
        else normal(s, at, { authProtocol: 'kerberos' })
      }
    }

    // ---- honest noise
    for (const a of people) {
      if (rng.chance(0.04)) {
        const t0 = workTime(dayStart)
        for (let k = 0, n = rng.int(1, 3); k < n; k++) emit(t0 + k * 20_000, { user: a.name, sourceIp: a.ip, asn: a.asn, outcome: 'failure', mfa: 'none', newDevice: false, privileged: false, serviceAccount: false, authProtocol: 'password' }, { noise: 'typo' })
        normal(a, t0 + 90_000, {}, { noise: 'typo' })
      }
      if (rng.chance(0.02)) {
        const t0 = workTime(dayStart)
        for (let k = 0, n = rng.int(1, 2); k < n; k++) emit(t0 + k * 60_000, { user: a.name, sourceIp: a.ip, asn: a.asn, outcome: 'failure', mfa: 'failed', newDevice: false, privileged: false, serviceAccount: false, authProtocol: 'password' }, { noise: 'denied_push' })
        normal(a, t0 + 3 * MIN, {}, { noise: 'denied_push' })
      }
      if (rng.chance(0.08)) {
        const t0 = workTime(dayStart)
        for (let k = 0, n = rng.int(1, 3); k < n; k++) normal(a, t0 + k * 90_000, { authProtocol: 'kerberos', spnRequested: true }, { noise: 'normal_ticket' })
      }
      if (d >= 1 && rng.chance(0.015)) {
        // A real flight: the gap always leaves room for the trip
        const to = rng.pick(TRAVEL_DESTINATIONS)
        const km = haversineKm(HOME_POINT, TRAVEL_POINTS.get(to) ?? HOME_POINT)
        const t0 = workTime(dayStart)
        const gapH = Math.ceil(km / 700) + 1 + rng.int(0, 5)
        normal(a, t0, {}, { noise: 'real_travel' })
        normal(a, t0 + gapH * HOUR, { country: to, sourceIp: attackerIp(), asn: 64650, newDevice: true }, { noise: 'real_travel' })
      }
    }
    for (const a of admins) {
      // One administrator per run flies abroad: honest, but a new country for a privileged account
      if (d >= 2 && a === admins[0]) normal(a, workTime(dayStart) + 12 * HOUR, { country: 'US', sourceIp: attackerIp(), asn: 64650, newDevice: true }, { noise: 'traveling_admin' })
    }
    for (let n = 0; n < 3; n++) {
      // An office behind one address: several colleagues fail once after a password-policy change
      const group = shuffle(people).slice(0, rng.chance(0.07) ? rng.int(5, 6) : rng.int(2, 4))
      const t0 = workTime(dayStart)
      const natIp = ip()
      group.forEach((a, k) => {
        emit(t0 + k * 2 * MIN, { user: a.name, sourceIp: natIp, asn: a.asn, outcome: 'failure', mfa: 'none', newDevice: false, privileged: false, serviceAccount: false, authProtocol: 'password' }, { noise: 'office_nat' })
        emit(t0 + k * 2 * MIN + 40_000, { user: a.name, sourceIp: natIp, asn: a.asn, outcome: 'success', mfa: 'passed', newDevice: false, privileged: false, serviceAccount: false, authProtocol: 'password' }, { noise: 'office_nat' })
      })
    }

    // ---- attacks (day 0 only builds history)
    if (d === 0) continue
    const attackAt = () => dayStart + rng.int(0, 24 * 60 - 1) * MIN
    const mark = (scenario: AuthScenario) => ({ attack: true, scenario, attackId: ++attackSeq })

    for (let n = 0; n < 4; n++) {
      const slow = rng.chance(0.2)
      const victims = shuffle(accounts.filter((a) => !a.privileged)).slice(0, slow ? rng.int(3, 4) : rng.int(8, 30))
      const src = attackerIp()
      const asn = rng.pick(ATTACKER_ASNS)
      const truth = mark('password_spray')
      let t = attackAt()
      for (const v of victims) {
        emit(t, { user: v.name, sourceIp: src, asn, country: rng.pick(ATTACK_ORIGINS), outcome: 'failure', mfa: 'none', newDevice: true, privileged: false, serviceAccount: false, authProtocol: 'password' }, truth)
        t += rng.int(5, 40) * 1000
      }
    }
    for (let n = 0; n < 4; n++) {
      const slow = rng.chance(0.15)
      const victim = rng.pick(people)
      const src = attackerIp()
      const truth = mark('brute_force')
      let t = attackAt()
      for (let k = 0, count = slow ? rng.int(3, 4) : rng.int(8, 20); k < count; k++) {
        emit(t, { user: victim.name, sourceIp: src, asn: 64601, country: rng.pick(ATTACK_ORIGINS), outcome: 'failure', mfa: 'none', newDevice: true, privileged: false, serviceAccount: false, authProtocol: 'password' }, truth)
        t += rng.int(5, 20) * 1000
      }
    }
    for (let n = 0; n < 4; n++) {
      const victim = rng.pick(people)
      const src = attackerIp()
      const country = rng.chance(0.5) ? 'CR' : rng.pick(ATTACK_ORIGINS)
      const truth = mark('mfa_fatigue')
      let t = attackAt()
      for (let k = 0, count = rng.int(5, 12); k < count; k++) {
        emit(t, { user: victim.name, sourceIp: src, asn: 64602, country, outcome: 'failure', mfa: 'failed', newDevice: true, privileged: false, serviceAccount: false, authProtocol: 'password' }, truth)
        t += rng.int(30, 90) * 1000
      }
      emit(t, { user: victim.name, sourceIp: src, asn: 64602, country, outcome: 'success', mfa: 'passed', newDevice: true, privileged: false, serviceAccount: false, authProtocol: 'password' }, truth)
    }
    for (let n = 0; n < 4; n++) {
      const victim = rng.pick(people)
      const t0 = attackAt()
      normal(victim, t0 - rng.int(10, 60) * MIN)
      const truth = mark('impossible_travel')
      emit(t0, { user: victim.name, sourceIp: attackerIp(), asn: 64603, country: rng.pick(ATTACK_ORIGINS), outcome: 'success', mfa: 'passed', newDevice: true, privileged: false, serviceAccount: false, authProtocol: 'oauth' }, truth)
    }
    for (let n = 0; n < 4; n++) {
      const slow = rng.chance(0.15)
      const victim = rng.pick(people)
      const truth = mark('kerberoasting')
      let t = attackAt()
      for (let k = 0, count = slow ? rng.int(2, 3) : rng.int(8, 30); k < count; k++) {
        emit(t, { user: victim.name, sourceIp: victim.ip, asn: victim.asn, outcome: 'success', mfa: 'none', newDevice: false, privileged: false, serviceAccount: false, authProtocol: 'kerberos', spnRequested: true }, truth)
        t += rng.int(2, 10) * 1000
      }
    }
    for (let n = 0; n < 4; n++) {
      const who = rng.chance(0.5) ? rng.pick(admins) : rng.pick(modernServices)
      const truth = mark('ntlm_downgrade')
      let t = attackAt()
      for (let k = 0, count = rng.int(1, 3); k < count; k++) {
        emit(t, { user: who.name, sourceIp: ip(), asn: who.asn, outcome: rng.chance(0.7) ? 'success' : 'failure', mfa: 'none', newDevice: false, privileged: who.privileged, serviceAccount: who.service, authProtocol: 'ntlm' }, truth)
        t += rng.int(5, 60) * 1000
      }
    }
    for (let n = 0; n < 3; n++) {
      const admin = rng.pick(admins.slice(1))
      const truth = mark('new_country_privileged')
      emit(attackAt(), { user: admin.name, sourceIp: attackerIp(), asn: 64604, country: rng.pick(ATTACK_ORIGINS), outcome: 'success', mfa: rng.chance(0.5) ? 'passed' : 'none', newDevice: true, privileged: true, serviceAccount: false, authProtocol: 'password' }, truth)
    }
    for (let n = 0; n < 3; n++) {
      const svc = rng.pick(modernServices)
      const truth = mark('service_account_interactive')
      emit(attackAt(), { user: svc.name, sourceIp: ip(), asn: svc.asn, outcome: 'success', mfa: 'none', newDevice: true, privileged: false, serviceAccount: true, authProtocol: 'password' }, truth)
    }
  }

  // Chronological order, ties broken by generation order so the same seed always gives the same stream
  return out.map((o, i) => ({ ...o, i })).sort((a, b) => a.at - b.at || a.i - b.i).map((o) => o.ev)
}
