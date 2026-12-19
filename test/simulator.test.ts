import { describe, expect, it } from 'vitest'
import { TransactionSchema } from '../src/engine/types.js'
import { evaluate } from '../src/sim/evaluate.js'
import { Random } from '../src/sim/random.js'
import { SCENARIOS, Simulator } from '../src/sim/simulator.js'

describe('Random', () => {
  it('is reproducible for the same seed', () => {
    const a = new Random(42)
    const b = new Random(42)
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()))
  })

  it('stays inside its ranges', () => {
    const r = new Random(1)
    for (let i = 0; i < 1000; i++) {
      const n = r.int(3, 7)
      expect(n).toBeGreaterThanOrEqual(3)
      expect(n).toBeLessThanOrEqual(7)
      expect(r.logNormal(100, 0.5)).toBeGreaterThan(0)
    }
    expect(() => r.pick([])).toThrow()
  })
})

describe('Simulator', () => {
  const events = new Simulator({ seed: 7 }).take(15_000)

  it('produces the same day for the same seed', () => {
    const again = new Simulator({ seed: 7 }).take(200)
    expect(again.map((e) => e.tx)).toEqual(events.slice(0, 200).map((e) => e.tx))
  })

  it('only emits transactions the public API would accept', () => {
    for (const e of events.slice(0, 2_000)) expect(TransactionSchema.safeParse(e.tx).success).toBe(true)
  })

  it('emits events in chronological order', () => {
    const times = events.map((e) => Date.parse(e.tx.timestamp))
    const outOfOrder = times.filter((t, i) => i > 0 && t < (times.at(i - 1) ?? 0))
    expect(outOfOrder).toEqual([])
  })

  it('keeps fraud rare and covers every attack type', () => {
    const frauds = events.filter((e) => e.fraud)
    expect(frauds.length / events.length).toBeGreaterThan(0.005)
    expect(frauds.length / events.length).toBeLessThan(0.05)
    expect(new Set(frauds.map((e) => e.scenario))).toEqual(new Set(SCENARIOS))
    expect(frauds.every((e) => e.attackId !== null)).toBe(true)
  })

  it('never exposes a full card number', () => {
    for (const e of events.slice(0, 500)) {
      expect(e.tx.cardId).toMatch(/^tok_/)
      expect(e.last4).toMatch(/^\d{4}$/)
    }
  })
})

describe('evaluation (quality gate)', () => {
  // A rule change that hurts detection or bothers more honest customers fails the build
  const ev = evaluate(2026, 20_000)

  it('stops almost every attack', () => {
    expect(ev.attacks.rate).toBeGreaterThanOrEqual(0.95)
    expect(ev.money.rate).toBeGreaterThanOrEqual(0.85)
  })

  it('keeps alerts precise and honest customers undisturbed', () => {
    // 0.85 flagged / 0.95 blocked before the legitimate "traveller with a new phone" and "recent SIM change" noise was added to the simulator
    expect(ev.flagged.precision).toBeGreaterThanOrEqual(0.84)
    expect(ev.flagged.falsePositiveRate).toBeLessThanOrEqual(0.003)
    expect(ev.blocked.precision).toBeGreaterThanOrEqual(0.92)
  })

  it('reports consistent counts', () => {
    const { tp, fp, tn, fn } = ev.flagged
    expect(tp + fp + tn + fn).toBe(ev.transactions)
    expect(tp + fn).toBe(ev.frauds)
    for (const [, stats] of Object.entries(ev.byScenario)) expect(stats.attacks).toBeGreaterThan(0)
    expect(Object.keys(ev.byScenario).sort()).toEqual([...SCENARIOS].sort())
  })
})
