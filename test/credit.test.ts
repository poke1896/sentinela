import { describe, expect, it } from 'vitest'
import { buildDeps, createApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { CREDIT_BANDS, CREDIT_SCALING, SCORECARD, monthlyPayment, probabilityOfDefault, scoreCredit, type CreditRequest } from '../src/credit/scorecard.js'
import { AuditLog, GENESIS_HASH, canonicalJson, hashEntry, verifyChain, type AuditEntry } from '../src/security/audit.js'
import { FraudEngine } from '../src/engine/engine.js'
import type { Transaction } from '../src/engine/types.js'

const good = {
  age: 38,
  monthlyIncomeCrc: 1_200_000,
  employment: 'salaried',
  monthsInJob: 60,
  otherMonthlyDebtCrc: 50_000,
  worstDelinquency24m: 'none',
  inquiries6m: 0,
  activeLoans: 1,
  cardUtilization: 0.2,
  amountCrc: 2_000_000,
  termMonths: 36,
  annualRatePct: 18,
} satisfies CreditRequest

describe('credit scorecard', () => {
  it('computes the French amortisation payment', () => {
    expect(monthlyPayment(1_200_000, 12, 12)).toBeCloseTo(106_618.55, 1)
  })

  it('maps points to PD with the documented log-odds scaling', () => {
    expect(probabilityOfDefault(CREDIT_SCALING.BASE_POINTS)).toBeCloseTo(0.02, 6)
    const odds = (p: number) => probabilityOfDefault(p) / (1 - probabilityOfDefault(p))
    expect(odds(CREDIT_SCALING.BASE_POINTS + CREDIT_SCALING.PDO) / odds(CREDIT_SCALING.BASE_POINTS)).toBeCloseTo(2, 6)
  })

  it('approves a strong applicant and explains the breakdown', () => {
    const r = scoreCredit(good)
    expect(r.decision).toBe('approve')
    expect(r.knockout).toBeNull()
    expect(r.breakdown).toHaveLength(SCORECARD.length)
    expect(r.points).toBe(r.breakdown.reduce((s, b) => s + b.points, 0))
    expect(r.probabilityOfDefault).toBeLessThan(CREDIT_BANDS.approveBelow)
  })

  it('returns the top 3 reasons by points', () => {
    const r = scoreCredit({ ...good, worstDelinquency24m: '31_60', inquiries6m: 5, cardUtilization: 0.95, employment: 'informal' })
    expect(r.reasons.map((x) => x.points)).toEqual([60, 45, 40])
    expect(r.reasons[0]?.reason).toBe('Atraso de 31–60 días en los últimos 24 meses')
  })

  it('knocks out 90+ day delinquency and DTI above 60%', () => {
    const a = scoreCredit({ ...good, worstDelinquency24m: '90_plus' })
    expect(a.decision).toBe('decline')
    expect(a.knockout?.reasonEn).toMatch(/90 days/)
    const b = scoreCredit({ ...good, monthlyIncomeCrc: 100_000 })
    expect(b.dti).toBeGreaterThan(0.6)
    expect(b.decision).toBe('decline')
    expect(b.knockout).not.toBeNull()
  })

  it('sends mid-risk applicants to review', () => {
    const r = scoreCredit({ ...good, worstDelinquency24m: '61_90', otherMonthlyDebtCrc: 300_000, inquiries6m: 5, cardUtilization: 0.7 })
    expect(r.knockout).toBeNull()
    expect(r.decision).toBe('review')
  })
})

describe('credit and audit HTTP API', () => {
  const makeApp = () => createApp(buildDeps(loadConfig({ NODE_ENV: 'test' })))
  const postScore = (app: ReturnType<typeof makeApp>, body: unknown) =>
    app.request('/v1/credit/score', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

  it('scores, validates and exposes the scorecard', async () => {
    const app = makeApp()
    const ok = await postScore(app, { ...good, annualRatePct: undefined })
    expect(ok.status).toBe(200)
    const body = (await ok.json()) as { decision: string; reference: string; scaling: { pdo: number } }
    expect(body.decision).toBe('approve')
    expect(body.scaling.pdo).toBe(40)
    const bad = await postScore(app, { ...good, age: 12 })
    expect(bad.status).toBe(400)
    expect(((await bad.json()) as { error: string }).error).toBe('invalid_request')
    const card = (await (await app.request('/v1/credit/scorecard')).json()) as { scorecard: unknown[]; bands: unknown }
    expect(card.scorecard).toHaveLength(SCORECARD.length)
    expect(card.bands).toEqual(CREDIT_BANDS)
  })

  it('audits credit decisions without personal data and verifies the chain', async () => {
    const app = makeApp()
    await postScore(app, good)
    await postScore(app, { ...good, worstDelinquency24m: '90_plus' })
    const page = (await (await app.request('/v1/audit?limit=999')).json()) as { anchor: string; entries: AuditEntry[] }
    expect(page.anchor).toBe(GENESIS_HASH)
    expect(page.entries.map((e) => e.decision)).toEqual(['approve', 'decline'])
    expect(JSON.stringify(page)).not.toContain('1200000')
    expect(verifyChain(page.anchor, page.entries).ok).toBe(true)
    expect(await (await app.request('/v1/audit/verify')).json()).toEqual({ ok: true, checked: 2, brokenAt: null })
  })
})

describe('audit hash chain', () => {
  const fill = (log: AuditLog, n: number) => {
    for (let i = 0; i < n; i++) log.append({ kind: i % 2 ? 'credit_decision' : 'tx_decision', subject: `s_${i}`, decision: 'review', score: 40 + i })
  }

  it('canonicalises with sorted keys', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: null }], c: 'x' } })).toBe('{"a":{"c":"x","d":[2,{"y":null,"z":1}]},"b":1}')
  })

  it('verifies a fresh chain and links entries', () => {
    const log = new AuditLog()
    fill(log, 5)
    const entries = log.tail(10)
    expect(entries[0]?.prevHash).toBe(GENESIS_HASH)
    expect(entries[1]?.prevHash).toBe(entries[0]?.hash)
    const { hash, ...rest } = entries[2] as AuditEntry
    expect(hashEntry(rest)).toBe(hash)
    expect(log.verify()).toEqual({ ok: true, checked: 5, brokenAt: null })
  })

  it('detects a change to any field of any entry at that seq', () => {
    const log = new AuditLog()
    fill(log, 6)
    const entries = log.tail(10)
    const mutations: Record<string, (e: AuditEntry) => void> = {
      seq: (e) => { e.seq += 100 },
      at: (e) => { e.at = '2020-01-01T00:00:00.000Z' },
      kind: (e) => { e.kind = e.kind === 'tx_decision' ? 'credit_decision' : 'tx_decision' },
      subject: (e) => { e.subject = 'other' },
      decision: (e) => { e.decision = 'approve' },
      score: (e) => { e.score += 1 },
      prevHash: (e) => { e.prevHash = 'f'.repeat(64) },
      hash: (e) => { e.hash = GENESIS_HASH },
    }
    for (const [field, mutate] of Object.entries(mutations)) {
      for (const i of [0, 3, 5]) {
        const copy = structuredClone(entries)
        const target = copy.at(i) as AuditEntry
        const original = target.seq
        mutate(target)
        const result = verifyChain(log.anchor, copy)
        expect(result.ok, `${field}@${i}`).toBe(false)
        expect(result.brokenAt, `${field}@${i}`).toBe(field === 'seq' ? original + 100 : original)
      }
    }
  })

  it('detects a deleted entry', () => {
    const log = new AuditLog()
    fill(log, 6)
    const copy = log.tail(10)
    copy.splice(2, 1)
    expect(verifyChain(log.anchor, copy).brokenAt).toBe(4)
  })

  it('detects tampering of the live log', () => {
    const log = new AuditLog()
    fill(log, 4)
    ;(log.tail(4)[1] as AuditEntry).score = 0
    expect(log.verify()).toEqual({ ok: false, checked: 1, brokenAt: 2 })
  })

  it('stays valid after trimming old entries', () => {
    const log = new AuditLog(10)
    fill(log, 25)
    expect(log.size).toBe(10)
    const entries = log.tail(200)
    expect(entries[0]?.seq).toBe(16)
    expect(log.anchor).toBe(entries[0]?.prevHash)
    expect(log.anchor).not.toBe(GENESIS_HASH)
    expect(log.verify()).toEqual({ ok: true, checked: 10, brokenAt: null })
  })
})

describe('structuring rule and audit of transactions', () => {
  const T0 = Date.parse('2026-12-10T10:00:00-06:00')
  const tx = (i: number, amount: number): Transaction => ({
    id: `t_${i}`,
    cardId: 'tok_struct',
    amount,
    currency: 'CRC',
    timestamp: new Date(T0 + i * 45 * 60_000).toISOString(),
    channel: 'atm',
    merchant: { name: 'ATM', mcc: '6011' },
    country: 'CR',
  })
  const reporting = 10_000 * 450

  it('reviews at 3 near-threshold payments in 24h and blocks at 4', () => {
    const e = new FraudEngine({ usdToCrc: 450 })
    const pts = [0, 1, 2, 3].map((i) => e.assess(tx(i, reporting * 0.9)).hits.find((h) => h.rule === 'structuring')?.points ?? 0)
    expect(pts).toEqual([0, 0, 60, 75])
  })

  it('ignores amounts at or above the threshold, below 80%, and spread over more than 24h', () => {
    const e = new FraudEngine({ usdToCrc: 450 })
    for (const amount of [reporting, reporting * 0.79, reporting * 1.2]) {
      for (let i = 0; i < 4; i++) expect(e.assess({ ...tx(i, amount), cardId: `tok_${amount}` }).hits.map((h) => h.rule)).not.toContain('structuring')
    }
    const slow = new FraudEngine({ usdToCrc: 450 })
    const day = (i: number) => ({ ...tx(i, reporting * 0.9), timestamp: new Date(T0 + i * 13 * 3_600_000).toISOString(), cardId: 'tok_slow' })
    for (let i = 0; i < 4; i++) expect(slow.assess(day(i)).hits.map((h) => h.rule)).not.toContain('structuring')
  })

  it('records review/block decisions only', async () => {
    const app = createApp(buildDeps(loadConfig({ NODE_ENV: 'test' })))
    const send = (t: Transaction) =>
      app.request('/v1/transactions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(t) })
    for (let i = 0; i < 3; i++) await send({ ...tx(i, 25_000), cardId: 'tok_calm', id: `c_${i}` })
    for (let i = 0; i < 3; i++) await send(tx(i, reporting * 0.9))
    const page = (await (await app.request('/v1/audit')).json()) as { entries: AuditEntry[] }
    expect(page.entries).toHaveLength(1)
    expect(page.entries[0]).toMatchObject({ kind: 'tx_decision', subject: 'tok_struct', decision: 'review' })
  })
})
