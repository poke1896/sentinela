import { describe, expect, it } from 'vitest'
import { decide, FraudEngine } from '../src/engine/engine.js'
import { costaRicaHour, haversineKm } from '../src/engine/geo.js'
import { MemoryProfileStore } from '../src/engine/profile.js'
import { RunningStats } from '../src/engine/stats.js'
import type { Transaction } from '../src/engine/types.js'

const SAN_JOSE = { lat: 9.9325, lon: -84.0796, city: 'San José' }
const LIBERIA = { lat: 10.6346, lon: -85.4377, city: 'Liberia' }
const T0 = Date.parse('2026-12-01T10:00:00-06:00')

let seq = 0
function tx(over: Partial<Transaction> & { at?: number } = {}): Transaction {
  const { at = T0, ...rest } = over
  seq += 1
  return {
    id: `t${seq}`,
    cardId: 'card_test',
    amount: 15_000,
    currency: 'CRC',
    timestamp: new Date(at).toISOString(),
    channel: 'pos',
    merchant: { name: 'Supermercado', mcc: '5411' },
    country: 'CR',
    location: SAN_JOSE,
    ...rest,
  }
}

const HOUR = 3_600_000

/** Ten ordinary purchases, one every 3 hours, so the card has a normal profile.
 *  Returns the next 3-hour slot; the last purchase happened 3 hours before it. */
function withHistory(engine: FraudEngine, cardId = 'card_test'): number {
  let at = T0
  for (let i = 0; i < 10; i++) {
    engine.assess(tx({ cardId, at, amount: 12_000 + i * 1_000, deviceId: 'phone-1' }))
    at += 3 * 3_600_000
  }
  return at
}

const rules = (e: FraudEngine, t: Transaction) => e.assess(t).hits.map((h) => h.rule)

describe('geo helpers', () => {
  it('measures San José to Liberia as about 170 km in a straight line', () => {
    expect(haversineKm(SAN_JOSE, LIBERIA)).toBeGreaterThan(160)
    expect(haversineKm(SAN_JOSE, LIBERIA)).toBeLessThan(180)
  })

  it('uses UTC-6 all year for Costa Rica', () => {
    expect(costaRicaHour('2026-12-01T08:30:00Z')).toBe(2)
    expect(costaRicaHour('2026-07-01T05:59:00Z')).toBe(23)
  })
})

describe('RunningStats (Welford)', () => {
  it('matches the two-pass mean and sample variance', () => {
    const xs = [3, 7, 7, 19, 24, 1, 9]
    const s = new RunningStats()
    xs.forEach((x) => s.push(x))
    const mean = xs.reduce((a, b) => a + b) / xs.length
    const variance = xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (xs.length - 1)
    expect(s.mean).toBeCloseTo(mean, 10)
    expect(s.variance).toBeCloseTo(variance, 10)
    expect(s.max).toBe(24)
  })

  it('returns a zero z-score when there is no spread yet', () => {
    const s = new RunningStats()
    s.push(5)
    expect(s.zScore(100)).toBe(0)
  })
})

describe('decision thresholds', () => {
  it('approves below 40, reviews from 40, blocks from 70', () => {
    expect(decide(39)).toBe('approve')
    expect(decide(40)).toBe('review')
    expect(decide(69)).toBe('review')
    expect(decide(70)).toBe('block')
  })
})

describe('rules', () => {
  it('approves an ordinary purchase with no reasons', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    const a = e.assess(tx({ at, amount: 14_000 }))
    expect(a.decision).toBe('approve')
    expect(a.hits).toEqual([])
  })

  it('flags velocity: 4 in 10 minutes reviews, 8 blocks', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    const decisions = Array.from({ length: 8 }, (_, i) => e.assess(tx({ at: at + i * 60_000 })).decision)
    expect(decisions.slice(0, 3)).toEqual(['approve', 'approve', 'approve'])
    expect(decisions[3]).toBe('review')
    expect(decisions[7]).toBe('block')
  })

  it('flags an amount far above the card history', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    const a = e.assess(tx({ at, amount: 900_000 }))
    expect(a.hits.map((h) => h.rule)).toContain('amount_anomaly')
    expect(a.hits[0]?.reason).toMatch(/veces el gasto típico/)
    expect(a.hits[0]?.reasonEn).toMatch(/times the usual spend/)
  })

  it('needs enough history before judging amounts', () => {
    const e = new FraudEngine()
    e.assess(tx({ amount: 10_000 }))
    expect(rules(e, tx({ at: T0 + 3_600_000, amount: 900_000 }))).not.toContain('amount_anomaly')
  })

  it('flags impossible travel between two card-present purchases', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    const a = e.assess(tx({ at: at - 3 * HOUR + 10 * 60_000, location: LIBERIA }))
    expect(a.hits.map((h) => h.rule)).toContain('impossible_travel')
    expect(a.hits.find((h) => h.rule === 'impossible_travel')?.reason).toMatch(/Liberia .* San José/)
  })

  it('allows the same trip when there was time to drive it', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    expect(rules(e, tx({ at: at + 2 * HOUR, location: LIBERIA }))).not.toContain('impossible_travel')
  })

  it('ignores online purchases for travel checks', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    const online = tx({ at: at + 60_000, channel: 'ecommerce', location: LIBERIA })
    expect(rules(e, online)).not.toContain('impossible_travel')
  })

  it('flags card testing and the cash-out that follows', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    const micro = (i: number) => tx({ at: at + i * 30_000, amount: 300, channel: 'ecommerce', deviceId: 'phone-1' })
    e.assess(micro(0))
    e.assess(micro(1))
    expect(rules(e, micro(2))).toContain('card_testing')
    const cashOut = e.assess(tx({ at: at + 5 * 60_000, amount: 200_000, channel: 'ecommerce', deviceId: 'phone-1' }))
    expect(cashOut.hits.find((h) => h.rule === 'card_testing')?.points).toBe(55)
    expect(cashOut.decision).toBe('block')
  })

  it('flags a first purchase from a new country, stronger when big and online', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    const small = e.assess(tx({ at, country: 'PA', location: { lat: 8.98, lon: -79.52, city: 'Panamá' } }))
    expect(small.hits.find((h) => h.rule === 'new_country')?.points).toBe(20)
    const e2 = new FraudEngine()
    const at2 = withHistory(e2)
    const big = e2.assess(tx({ at: at2, country: 'NG', channel: 'ecommerce', amount: 300_000, deviceId: 'phone-1' }))
    expect(big.hits.find((h) => h.rule === 'new_country')?.reason).toMatch(/Nigeria/)
  })

  it('flags large ATM withdrawals at night (Costa Rica time)', () => {
    const e = new FraudEngine()
    withHistory(e)
    const night = Date.parse('2026-12-05T02:30:00-06:00')
    const atm = { channel: 'atm' as const, merchant: { name: 'Cajero', mcc: '6011' } }
    expect(e.assess(tx({ at: night, amount: 200_000, ...atm })).hits.find((h) => h.rule === 'night_cash')?.points).toBe(40)
    expect(e.assess(tx({ at: night + 60_000, amount: 20_000, ...atm })).hits.find((h) => h.rule === 'night_cash')?.points).toBe(15)
    expect(rules(e, tx({ at: Date.parse('2026-12-05T14:00:00-06:00'), amount: 200_000, ...atm }))).not.toContain('night_cash')
  })

  it('flags risky merchant categories', () => {
    const e = new FraudEngine()
    expect(rules(e, tx({ merchant: { name: 'Casino', mcc: '7995' } }))).toContain('risky_merchant')
  })

  it('flags a big online purchase from a new device', () => {
    const e = new FraudEngine()
    let at = T0
    for (let i = 0; i < 5; i++) {
      e.assess(tx({ at, channel: 'ecommerce', deviceId: 'phone-1', location: undefined }))
      at += 3_600_000
    }
    expect(rules(e, tx({ at, channel: 'ecommerce', deviceId: 'laptop-x', amount: 150_000 }))).toContain('new_device')
    expect(rules(e, tx({ at: at + 3_600_000, channel: 'ecommerce', deviceId: 'laptop-y', amount: 5_000 }))).not.toContain('new_device')
  })
})

describe('account takeover and SIM swap', () => {
  const ecom = { channel: 'ecommerce', location: undefined } as const
  const warm = (e: FraudEngine, cardId = 'card_ato') => {
    let at = T0
    for (let i = 0; i < 6; i++) {
      e.assess(tx({ cardId, at, deviceId: 'phone-1', amount: 14_000 + i * 500 }))
      at += 3 * HOUR
    }
    return at
  }

  it('fires 70 on new device + new country + big payment and replaces new_device/new_country points', () => {
    const e = new FraudEngine()
    const at = warm(e)
    const a = e.assess(tx({ ...ecom, cardId: 'card_ato', at, country: 'NG', deviceId: 'dev-evil', amount: 250_000 }))
    expect(a.hits.find((h) => h.rule === 'account_takeover')?.points).toBe(70)
    expect(a.hits.map((h) => h.rule)).not.toContain('new_device')
    expect(a.hits.map((h) => h.rule)).not.toContain('new_country')
  })

  it('fires 45 on new device + new place with a modest payment, and nothing on a small one', () => {
    const e = new FraudEngine()
    const at = warm(e)
    expect(e.assess(tx({ ...ecom, cardId: 'card_ato', at, country: 'US', deviceId: 'dev-x', amount: 40_000 })).hits.find((h) => h.rule === 'account_takeover')?.points).toBe(45)
    expect(rules(e, tx({ ...ecom, cardId: 'card_ato', at: at + 5 * HOUR, country: 'US', deviceId: 'dev-y', amount: 3_000 }))).not.toContain('account_takeover')
  })

  it('remembers signals inside the 30-minute window but not outside it', () => {
    const e = new FraudEngine()
    const at = warm(e)
    e.assess(tx({ ...ecom, cardId: 'card_ato', at, country: 'US', deviceId: 'dev-x', amount: 2_000 })) // signals, too small to fire
    const soon = e.assess(tx({ ...ecom, cardId: 'card_ato', at: at + 10 * 60_000, deviceId: 'dev-x', amount: 150_000, merchant: { name: 'Cripto', mcc: '6051' } }))
    expect(soon.hits.find((h) => h.rule === 'account_takeover')?.points).toBe(70)
    const late = new FraudEngine()
    const at2 = warm(late)
    late.assess(tx({ ...ecom, cardId: 'card_ato', at: at2, country: 'US', deviceId: 'dev-x', amount: 2_000 }))
    expect(rules(late, tx({ ...ecom, cardId: 'card_ato', at: at2 + 40 * 60_000, deviceId: 'dev-x', amount: 150_000 }))).not.toContain('account_takeover')
  })

  it('does not flag a traveller who uses the usual phone abroad', () => {
    const e = new FraudEngine()
    const at = warm(e)
    expect(rules(e, tx({ ...ecom, cardId: 'card_ato', at, country: 'US', deviceId: 'phone-1', amount: 300_000 }))).not.toContain('account_takeover')
  })

  it('sim_swap needs the field, a transfer or big payment, and a recent change', () => {
    const e = new FraudEngine()
    const at = warm(e)
    const transfer = { merchant: { name: 'Envío de dinero', mcc: '4829' }, deviceId: 'phone-1', ...ecom }
    const hit = (extra: NonNullable<Parameters<typeof tx>[0]>) => e.assess(tx({ ...transfer, cardId: 'card_ato', ...extra })).hits.find((h) => h.rule === 'sim_swap')
    expect(hit({ at, amount: 60_000 })).toBeUndefined() // field absent: does nothing
    expect(hit({ at: at + HOUR, amount: 60_000, phoneChangedHoursAgo: 5 })?.points).toBe(65)
    expect(hit({ at: at + 2 * HOUR, amount: 60_000, phoneChangedHoursAgo: 49 })).toBeUndefined()
    expect(hit({ at: at + 3 * HOUR, amount: 5_000, merchant: { name: 'Super', mcc: '5411' }, phoneChangedHoursAgo: 5 })).toBeUndefined()
    expect(hit({ at: at + 4 * HOUR, amount: 120_000, merchant: { name: 'Super', mcc: '5411' }, phoneChangedHoursAgo: 48 })?.points).toBe(65)
    expect(hit({ at: at + 5 * HOUR, amount: 90_000, deviceId: 'new-phone', phoneChangedHoursAgo: 2 })?.points).toBe(80)
  })

  it('does not count the transfer twice (risky_merchant is replaced)', () => {
    const e = new FraudEngine()
    const at = warm(e)
    const a = e.assess(tx({ ...ecom, cardId: 'card_ato', at, deviceId: 'phone-1', amount: 60_000, merchant: { name: 'Envío de dinero', mcc: '4829' }, phoneChangedHoursAgo: 3 }))
    expect(a.hits.map((h) => h.rule)).toContain('sim_swap')
    expect(a.hits.map((h) => h.rule)).not.toContain('risky_merchant')
  })
})

describe('engine behaviour', () => {
  it('caps the score at 100 and sorts reasons by weight', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    const a = e.assess(
      tx({ at: at - 3 * HOUR + 60_000, amount: 2_000_000, country: 'NG', location: LIBERIA, merchant: { name: 'Cripto', mcc: '6051' } }),
    )
    expect(a.score).toBe(100)
    const points = a.hits.map((h) => h.points)
    expect(points).toEqual([...points].sort((x, y) => y - x))
  })

  it('converts dollars with the live rate function', () => {
    let rate = 450
    const e = new FraudEngine({ usdToCrc: () => rate })
    expect(e.assess(tx({ currency: 'USD', amount: 10 })).amountCrc).toBe(4_500)
    rate = 500
    expect(e.assess(tx({ currency: 'USD', amount: 10, at: T0 + 3_600_000 })).amountCrc).toBe(5_000)
  })

  it('does not learn from flagged payments', () => {
    const e = new FraudEngine()
    const at = withHistory(e)
    e.assess(tx({ at: at - 3 * HOUR + 60_000, location: LIBERIA })) // impossible travel: flagged
    // Still measured from San José, so a second purchase in Liberia is flagged again
    expect(rules(e, tx({ at: at - 3 * HOUR + 120_000, location: LIBERIA }))).toContain('impossible_travel')
  })

  it('evicts the least recently used card when the store is full', () => {
    const store = new MemoryProfileStore(2)
    const a = store.get('a')
    store.get('b')
    store.get('a') // touch a
    store.get('c') // evicts b
    expect(store.size()).toBe(2)
    expect(store.get('a')).toBe(a)
  })

  it('drops attempts older than the 30-minute window', () => {
    const e = new FraudEngine()
    for (let i = 0; i < 3; i++) e.assess(tx({ at: T0 + i * 1000 }))
    // An hour later the earlier burst no longer counts towards velocity
    expect(rules(e, tx({ at: T0 + 3_600_000 }))).not.toContain('velocity')
  })
})

describe('snapshot', () => {
  it('is read-only and reflects the learned profile', () => {
    const store = new MemoryProfileStore(5)
    const engine = new FraudEngine({ store })
    expect(engine.snapshot('unknown_card')).toEqual({ txCount: 0, typicalCrc: 0, knownCountries: [], knownDevices: 0, lastCity: null })
    expect(store.size()).toBe(0)
    engine.assess({
      id: 's1',
      cardId: 'card_snap',
      amount: 10_000,
      currency: 'CRC',
      timestamp: '2026-12-10T10:00:00-06:00',
      channel: 'pos',
      merchant: { name: 'Super', mcc: '5411' },
      country: 'CR',
      location: { lat: 9.93, lon: -84.08, city: 'San Jos�' },
      deviceId: 'dev1',
    })
    expect(engine.snapshot('card_snap')).toEqual({ txCount: 1, typicalCrc: 10_000, knownCountries: ['CR'], knownDevices: 1, lastCity: 'San Jos�' })
  })
})
