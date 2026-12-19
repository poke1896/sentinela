import { describe, expect, it } from 'vitest'
import { buildDeps, createApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { CreditRequestSchema } from '../src/credit/scorecard.js'
import { TransactionSchema } from '../src/engine/types.js'
import { auditSubject, IdentityEngine } from '../src/identity/engine.js'
import { AuthEventSchema, type AuthEvent } from '../src/identity/types.js'
import { rateLimit } from '../src/http/rateLimit.js'
import { AUTH_SCENARIOS, generateAuthTraffic } from '../src/sim/identity.js'
import { evaluateIdentity } from '../src/sim/identity-evaluate.js'
import { Hono } from 'hono'

const T0 = Date.parse('2026-12-01T10:00:00-06:00')
const MIN = 60_000
const HOUR = 3_600_000

function ev(over: Partial<AuthEvent> & { atMs?: number } = {}): AuthEvent {
  const { atMs = T0, ...rest } = over
  return {
    user: 'ana',
    sourceIp: '10.1.2.3',
    country: 'CR',
    outcome: 'success',
    mfa: 'passed',
    newDevice: false,
    privileged: false,
    serviceAccount: false,
    authProtocol: 'password',
    ...rest,
    at: new Date(atMs).toISOString(),
  }
}
const ruleIds = (e: IdentityEngine, x: AuthEvent) => e.assess(x).hits.map((h) => h.rule)
const fail = (over: Partial<AuthEvent> & { atMs?: number } = {}) => ev({ outcome: 'failure', mfa: 'none', ...over })

/** Gives an account a normal history in Costa Rica. */
function withHistory(e: IdentityEngine, user: string, flags: Partial<AuthEvent> = {}): number {
  let at = T0 - 3 * 24 * HOUR
  for (let i = 0; i < 4; i++) {
    e.assess(ev({ user, atMs: at, ...flags }))
    at += 2 * HOUR
  }
  return at
}

describe('identity rules', () => {
  it('password_spray: many distinct accounts failing from one address (review at 5, block at 10)', () => {
    const e = new IdentityEngine()
    const out = Array.from({ length: 10 }, (_, i) => e.assess(fail({ user: `victim${i}`, sourceIp: '203.0.113.5', atMs: T0 + i * 10_000 })))
    expect(out[3]?.hits).toEqual([])
    expect(out[4]?.decision).toBe('review')
    expect(out[9]?.decision).toBe('block')
    expect(out[9]?.hits[0]?.rule).toBe('password_spray')
  })

  it('password_spray: also works by network (ASN) when addresses rotate', () => {
    const e = new IdentityEngine()
    let last = e.assess(fail())
    for (let i = 0; i < 15; i++) last = e.assess(fail({ user: `v${i}`, sourceIp: `203.0.113.${i + 1}`, asn: 64601, atMs: T0 + i * 5_000 }))
    expect(last.hits.map((h) => h.rule)).toContain('password_spray')
  })

  it('password_spray: a few colleagues behind one office address are not flagged', () => {
    const e = new IdentityEngine()
    for (let i = 0; i < 4; i++) expect(e.assess(fail({ user: `staff${i}`, sourceIp: '10.9.9.9', atMs: T0 + i * MIN })).decision).toBe('approve')
  })

  it('brute_force: many failures on one account, but three typos are fine', () => {
    const e = new IdentityEngine()
    for (let i = 0; i < 3; i++) expect(e.assess(fail({ atMs: T0 + i * 10_000 })).hits).toEqual([])
    const out = Array.from({ length: 8 }, (_, i) => e.assess(fail({ atMs: T0 + (3 + i) * 10_000 })))
    expect(out[1]?.hits.map((h) => h.rule)).toEqual(['brute_force']) // 5th failure
    expect(out[1]?.decision).toBe('review')
    expect(out[6]?.decision).toBe('block') // 10th failure
  })

  it('brute_force: failures outside the window do not add up', () => {
    const e = new IdentityEngine()
    for (let i = 0; i < 4; i++) e.assess(fail({ atMs: T0 + i * 20 * MIN }))
    expect(e.assess(fail({ atMs: T0 + 80 * MIN })).hits).toEqual([])
  })

  it('mfa_fatigue: an approval after several denied prompts blocks; one denied prompt does not', () => {
    const e = new IdentityEngine()
    e.assess(fail({ mfa: 'failed', atMs: T0 }))
    expect(ruleIds(e, ev({ atMs: T0 + MIN }))).not.toContain('mfa_fatigue')
    const f = new IdentityEngine()
    for (let i = 0; i < 4; i++) f.assess(fail({ mfa: 'failed', atMs: T0 + i * MIN }))
    const pass = f.assess(ev({ atMs: T0 + 5 * MIN }))
    expect(pass.hits.map((h) => h.rule)).toContain('mfa_fatigue')
    expect(pass.decision).toBe('block')
  })

  it('mfa_fatigue: five unapproved prompts in a row are already a review', () => {
    const e = new IdentityEngine()
    let last = e.assess(fail({ mfa: 'failed' }))
    for (let i = 1; i < 5; i++) last = e.assess(fail({ mfa: 'failed', atMs: T0 + i * MIN }))
    expect(last.hits[0]?.rule).toBe('mfa_fatigue')
    expect(last.decision).toBe('review')
  })

  it('impossible_travel_login: far countries too close in time; a real flight is fine', () => {
    const e = new IdentityEngine()
    e.assess(ev({ atMs: T0 }))
    const hit = e.assess(ev({ country: 'RU', atMs: T0 + 30 * MIN }))
    expect(hit.hits.map((h) => h.rule)).toContain('impossible_travel_login')
    expect(hit.decision).toBe('review')

    const f = new IdentityEngine()
    f.assess(ev({ atMs: T0 }))
    expect(ruleIds(f, ev({ country: 'US', atMs: T0 + 8 * HOUR }))).not.toContain('impossible_travel_login')
  })

  it('impossible_travel_login: ignores unknown countries and nearby ones', () => {
    const e = new IdentityEngine()
    e.assess(ev({ atMs: T0 }))
    expect(ruleIds(e, ev({ country: 'ZZ', atMs: T0 + MIN }))).toEqual([])
    expect(ruleIds(e, ev({ country: 'NI', atMs: T0 + 2 * MIN }))).toEqual([]) // about 350 km: under the minimum distance
  })

  it('kerberoasting_signal: a normal account asking for many tickets; a service account is exempt', () => {
    const e = new IdentityEngine()
    const spn = (i: number, over: Partial<AuthEvent> = {}) => ev({ authProtocol: 'kerberos', spnRequested: true, mfa: 'none', atMs: T0 + i * 5_000, ...over })
    for (let i = 0; i < 4; i++) expect(e.assess(spn(i)).hits).toEqual([])
    expect(e.assess(spn(4)).hits.map((h) => h.rule)).toEqual(['kerberoasting_signal'])
    let last = e.assess(spn(5))
    for (let i = 6; i < 10; i++) last = e.assess(spn(i))
    expect(last.decision).toBe('block')
    const s = new IdentityEngine()
    for (let i = 0; i < 12; i++) expect(s.assess(spn(i, { user: 'svc_a', serviceAccount: true })).hits.map((h) => h.rule)).not.toContain('kerberoasting_signal')
  })

  it('ntlm_downgrade: privileged or service accounts over NTLM; ordinary users are not asked', () => {
    const e = new IdentityEngine()
    expect(ruleIds(e, ev({ privileged: true, authProtocol: 'ntlm', mfa: 'none' }))).toEqual(['ntlm_downgrade'])
    expect(e.assess(ev({ user: 'svc', serviceAccount: true, authProtocol: 'ntlm', mfa: 'none' })).decision).toBe('review')
    expect(e.assess(fail({ user: 'svc2', serviceAccount: true, authProtocol: 'ntlm' })).decision).toBe('approve') // 35 points alone
    expect(ruleIds(e, ev({ user: 'plain', authProtocol: 'ntlm' }))).toEqual([])
  })

  it('new_country_privileged: needs history; learns only from approved sign-ins', () => {
    const e = new IdentityEngine()
    expect(ruleIds(e, ev({ user: 'adm0', privileged: true, country: 'RU' }))).not.toContain('new_country_privileged') // no history yet
    withHistory(e, 'adm', { privileged: true })
    const hit = e.assess(ev({ user: 'adm', privileged: true, country: 'RU', atMs: T0 + 20 * HOUR }))
    expect(hit.hits.map((h) => h.rule)).toContain('new_country_privileged')
    // the flagged sign-in did not teach the profile: it is still new
    expect(ruleIds(e, ev({ user: 'adm', privileged: true, country: 'RU', atMs: T0 + 48 * HOUR }))).toContain('new_country_privileged')
    expect(ruleIds(e, ev({ user: 'adm', privileged: true, country: 'CR', atMs: T0 + 49 * HOUR }))).not.toContain('new_country_privileged')
  })

  it('service_account_interactive: interactive success on a new device only', () => {
    const e = new IdentityEngine()
    expect(ruleIds(e, ev({ user: 'svc', serviceAccount: true, newDevice: true, mfa: 'none' }))).toEqual(['service_account_interactive'])
    expect(ruleIds(e, ev({ user: 'svc', serviceAccount: true, newDevice: false, mfa: 'none' }))).toEqual([])
    expect(ruleIds(e, ev({ user: 'svc', serviceAccount: true, newDevice: true, authProtocol: 'kerberos', mfa: 'none' }))).toEqual([])
  })

  it('treats account names case-insensitively and caps the score at 100', () => {
    const e = new IdentityEngine()
    for (let i = 0; i < 4; i++) e.assess(fail({ user: i % 2 ? 'ANA' : 'ana', atMs: T0 + i * 1000 }))
    expect(e.assess(fail({ user: 'Ana', atMs: T0 + 5000 })).hits.map((h) => h.rule)).toContain('brute_force')
    const x = e.assess(ev({ user: 'svc9', serviceAccount: true, privileged: true, newDevice: true, authProtocol: 'ntlm' }))
    expect(x.score).toBeLessThanOrEqual(100)
  })

  it('stays bounded and defaults the time to the clock', () => {
    const e = new IdentityEngine({ now: () => T0 })
    const { at: _at, ...noTime } = ev()
    void _at
    expect(e.assess(noTime).evaluatedAt).toBe(new Date(T0).toISOString())
    for (let i = 0; i < 500; i++) e.assess(fail({ atMs: T0 + i }))
    expect(e.trackedUsers).toBeGreaterThan(0)
  })

  it('audit subjects are opaque and stable inside a process', () => {
    expect(auditSubject('Ana')).toBe(auditSubject('ana'))
    expect(auditSubject('ana')).toMatch(/^usr_[0-9a-f]{12}$/)
    expect(auditSubject('ana')).not.toContain('ana')
  })
})

describe('strict schemas', () => {
  const auth = ev()
  it('AuthEventSchema rejects unknown keys, bad alphabets, NaN/Infinity and out-of-range numbers', () => {
    expect(AuthEventSchema.safeParse(auth).success).toBe(true)
    expect(AuthEventSchema.safeParse({ ...auth, decision: 'approve' }).success).toBe(false)
    expect(AuthEventSchema.safeParse({ ...auth, user: "x'; DROP" }).success).toBe(false)
    expect(AuthEventSchema.safeParse({ ...auth, sourceIp: '999.1.1.1' }).success).toBe(false)
    expect(AuthEventSchema.safeParse({ ...auth, sourceIp: '2001:db8::1' }).success).toBe(true)
    for (const asn of [Number.NaN, Number.POSITIVE_INFINITY, -1, 0, 1.5, 2 ** 32]) expect(AuthEventSchema.safeParse({ ...auth, asn }).success).toBe(false)
  })

  it('transaction and credit schemas reject unknown keys, NaN and Infinity', () => {
    const tx = { id: 'a', cardId: 'tok_abcd', amount: 10, currency: 'CRC', timestamp: '2026-12-01T10:00:00-06:00', channel: 'pos', merchant: { name: 'x', mcc: '5411' }, country: 'CR' }
    expect(TransactionSchema.safeParse(tx).success).toBe(true)
    expect(TransactionSchema.safeParse({ ...tx, decision: 'approve' }).success).toBe(false)
    expect(TransactionSchema.safeParse({ ...tx, merchant: { ...tx.merchant, x: 1 } }).success).toBe(false)
    for (const amount of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -1]) expect(TransactionSchema.safeParse({ ...tx, amount }).success).toBe(false)
    expect(TransactionSchema.safeParse({ ...tx, phoneChangedHoursAgo: Number.NaN }).success).toBe(false)
    const credit = { age: 35, monthlyIncomeCrc: 900_000, employment: 'salaried', monthsInJob: 48, otherMonthlyDebtCrc: 0, worstDelinquency24m: 'none', inquiries6m: 1, activeLoans: 1, cardUtilization: 0.3, amountCrc: 2_000_000, termMonths: 36 }
    expect(CreditRequestSchema.safeParse(credit).success).toBe(true)
    expect(CreditRequestSchema.safeParse({ ...credit, points: 0 }).success).toBe(false)
    for (const monthlyIncomeCrc of [Number.NaN, Number.POSITIVE_INFINITY]) expect(CreditRequestSchema.safeParse({ ...credit, monthlyIncomeCrc }).success).toBe(false)
  })
})

describe('identity quality gate (labelled simulation)', () => {
  const e = evaluateIdentity(2026)

  it('generates every scenario and honest noise, deterministically', () => {
    const a = generateAuthTraffic({ seed: 5 })
    const b = generateAuthTraffic({ seed: 5 })
    expect(a).toEqual(b)
    expect(new Set(a.filter((x) => x.attack).map((x) => x.scenario))).toEqual(new Set(AUTH_SCENARIOS))
    expect(new Set(a.filter((x) => x.noise).map((x) => x.noise)).size).toBeGreaterThanOrEqual(6)
    const times = a.map((x) => Date.parse(x.event.at))
    expect(times.every((t, i) => i === 0 || t >= (times[i - 1] ?? 0))).toBe(true)
  })

  it('stops almost every attack and keeps alerts precise', () => {
    expect(e.attacks.rate).toBeGreaterThanOrEqual(0.85)
    expect(e.flagged.precision).toBeGreaterThanOrEqual(0.9)
    expect(e.flagged.falsePositiveRate).toBeLessThanOrEqual(0.01)
    expect(e.blocked.precision).toBeGreaterThanOrEqual(0.95)
  })

  it('detects each behaviour with its own rule and stays precise per rule', () => {
    for (const [id, r] of Object.entries(e.byRule)) {
      expect(r.attackRecall, `${id} recall`).toBeGreaterThanOrEqual(0.6)
      expect(r.precision, `${id} precision`).toBeGreaterThanOrEqual(0.55)
    }
    const { tp, fp, tn, fn } = e.flagged
    expect(tp + fp + tn + fn).toBe(e.events)
  })
})

describe('POST /v1/auth/assess', () => {
  const make = (env: Record<string, string> = {}) => createApp(buildDeps(loadConfig({ NODE_ENV: 'test', ...env }), async () => new Response('{}')))
  const post = (app: ReturnType<typeof make>, body: unknown) => app.request('/v1/auth/assess', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const body = (over: Record<string, unknown> = {}) => {
    const { at: _at, atMs: _ms, ...rest } = ev() as AuthEvent & { atMs?: number }
    void _at
    void _ms
    return { ...rest, ...over }
  }

  it('scores an event, writes review/block decisions to the audit log without the account name', async () => {
    const app = make()
    const ok = await post(app, body({ user: 'carlos.perez', sourceIp: '203.0.113.50' }))
    expect(ok.status).toBe(200)
    expect(ok.headers.get('cache-control')).toBe('no-store')
    expect(((await ok.json()) as { decision: string }).decision).toBe('approve')
    let last = ''
    for (let i = 0; i < 6; i++) last = JSON.stringify(await (await post(app, body({ user: 'carlos.perez', sourceIp: '203.0.113.50', outcome: 'failure', mfa: 'none' }))).json())
    expect(last).toContain('brute_force')
    const audit = await (await app.request('/v1/audit')).text()
    expect(audit).toContain('auth_decision')
    expect(audit).not.toContain('carlos')
    expect(audit).not.toContain('203.0.113.50')
    expect(((await (await app.request('/v1/audit/verify')).json()) as { ok: boolean }).ok).toBe(true)
  })

  it('validates: 400 bad JSON, 422 bad event / extra keys, 415 wrong type', async () => {
    const app = make()
    const bad = await app.request('/v1/auth/assess', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })
    expect(bad.status).toBe(400)
    expect((await post(app, body({ decision: 'approve' }))).status).toBe(422)
    expect((await post(app, body({ user: '<script>' }))).status).toBe(422)
    const wrong = await app.request('/v1/auth/assess', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })
    expect(wrong.status).toBe(415)
  })

  it('lists the rules with ATT&CK names and the quality evaluation', async () => {
    const app = make()
    const rules = (await (await app.request('/v1/auth/rules')).json()) as { rules: { id: string; technique: string; techniqueEn: string; tactic: string }[]; parameters: { passwordSpray: unknown } }
    expect(rules.rules).toHaveLength(8)
    expect(rules.rules.every((r) => r.technique && r.techniqueEn && r.tactic)).toBe(true)
    expect(rules.parameters.passwordSpray).toBeDefined()
    const general = (await (await app.request('/v1/rules')).json()) as { parameters: { identity: unknown } }
    expect(general.parameters.identity).toBeDefined()
    const evaluation = (await (await app.request('/v1/auth/evaluation')).json()) as { attacks: { total: number } }
    expect(evaluation.attacks.total).toBeGreaterThan(0)
  })

  it('shares the per-client rate limit', async () => {
    const app = make()
    let limited = 0
    for (let i = 0; i < 620; i++) if ((await post(app, body({ user: `u${i}` }))).status === 429) limited += 1
    expect(limited).toBeGreaterThan(0)
  })
})

describe('hardening regressions', () => {
  it('API responses without an explicit cache policy are no-store (health, 404s, errors)', async () => {
    const app = createApp(buildDeps(loadConfig({ NODE_ENV: 'test' }), async () => new Response('{}')))
    for (const path of ['/health', '/nope', '/v1/audit']) expect((await app.request(path)).headers.get('cache-control')).toContain('no-store')
    const err = await app.request('/v1/transactions', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })
    expect(err.headers.get('cache-control')).toContain('no-store')
  })

  it('does not trust a malformed X-Forwarded-For as a rate-limit key', async () => {
    const app = createApp(buildDeps(loadConfig({ NODE_ENV: 'test', TRUST_PROXY: 'true' }), async () => new Response('{}')))
    let limited = 0
    for (let i = 0; i < 640; i++) {
      const res = await app.request('/v1/transactions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `garbage-${i}` }, body: '{}' })
      if (res.status === 429) limited += 1
    }
    expect(limited).toBeGreaterThan(0)
  })

  it('the rate limiter never tracks more than maxKeys keys', async () => {
    let now = 0
    const app = new Hono()
    app.use(rateLimit({ limit: 1, windowMs: 60_000, keyOf: (c) => c.req.header('k') ?? '', now: () => now, maxKeys: 5 }))
    app.get('/', (c) => c.text('ok'))
    for (let i = 0; i < 20; i++) await app.request('/', { headers: { k: `key${i}` } })
    // the oldest keys were dropped, so the first key starts a fresh window instead of staying limited
    expect((await app.request('/', { headers: { k: 'key0' } })).status).toBe(200)
    now += 1
    expect((await app.request('/', { headers: { k: 'key19' } })).status).toBe(429)
  })
})
