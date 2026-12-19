import type { Channel, Transaction } from '../engine/types.js'
import { haversineKm } from '../engine/geo.js'
import { THRESHOLDS } from '../engine/rules.js'
import { ABROAD, CR_CITIES, ELECTRONICS, FRAUD_ORIGINS, HOME_WEIGHTS, MERCHANTS, type City, type MerchantType } from './catalog.js'
import { Random } from './random.js'

export const SCENARIOS = ['card_testing', 'account_takeover', 'cloned_card', 'stolen_card_spree', 'night_atm', 'structuring', 'sim_swap'] as const
export type Scenario = (typeof SCENARIOS)[number]

export interface SimEvent {
  tx: Transaction
  /** Ground truth, known only because the data is simulated. Used to measure the engine. */
  fraud: boolean
  scenario: Scenario | null
  /** Groups the transactions of one attack, to measure attacks stopped (not only transactions). */
  attackId: number | null
  last4: string
}

export interface SimulatorOptions {
  seed?: number
  cards?: number
  /** Probability that the next generated event starts a fraud attack. */
  fraudRate?: number
  /** Simulated start time (epoch ms). */
  start?: number
  /** Mean simulated seconds between legitimate transactions across all cards. */
  meanGapSec?: number
}

interface Cardholder {
  id: string
  last4: string
  home: City
  spend: number
  devices: string[]
  legitCount: number
  attacked: boolean
  /** Where the owner physically is, and since when: legitimate travel respects road time. */
  here: City
  hereSince: number
}

interface Pending {
  at: number
  build: (at: number) => SimEvent
}

const MINUTE = 60_000
/** Rate the simulator assumes (matches the engine's default) when sizing amounts relative to the reporting threshold. */
const SIM_USD_CRC = 450
const roundTo = (n: number, step: number) => Math.max(step, Math.round(n / step) * step)

export class Simulator {
  private readonly rng: Random
  private readonly holders: Cardholder[]
  private readonly fraudRate: number
  private readonly meanGapMs: number
  private clock: number
  private seq = 0
  private attacks = 0
  private pending: Pending[] = []
  private nextLegitAt: number | undefined

  constructor(options: SimulatorOptions = {}) {
    this.rng = new Random(options.seed ?? 2026)
    this.fraudRate = options.fraudRate ?? 0.004
    this.meanGapMs = (options.meanGapSec ?? 12) * 1000
    this.clock = options.start ?? Date.parse('2026-12-01T06:00:00-06:00')
    this.holders = Array.from({ length: options.cards ?? 400 }, (_, i) => this.makeHolder(i))
  }

  next(): SimEvent {
    // Emit whichever comes first: a scheduled attack step or the next ordinary purchase
    this.nextLegitAt ??= this.clock + Math.max(1000, this.rng.exp(this.meanGapMs))
    const head = this.pending[0]
    if (head && head.at <= this.nextLegitAt) {
      this.pending.shift()
      return head.build(head.at)
    }
    this.clock = this.nextLegitAt
    this.nextLegitAt = undefined
    if (this.rng.chance(this.fraudRate)) this.startAttack()
    return this.legit()
  }

  take(n: number): SimEvent[] {
    return Array.from({ length: n }, () => this.next())
  }

  // ---------------------------------------------------------------- legitimate

  private makeHolder(i: number): Cardholder {
    const r = this.rng
    const devices = Array.from({ length: r.int(1, 2) }, () => `dev_${r.int(0, 0xffffff).toString(16)}`)
    const holder: Cardholder = {
      id: `tok_${(i * 7919 + 104729).toString(36)}`,
      last4: String(r.int(1000, 9999)),
      home: weightedCity(r, CR_CITIES, HOME_WEIGHTS),
      spend: r.logNormal(1, 0.35),
      devices,
      legitCount: 0,
      attacked: false,
      here: CR_CITIES[0] as City,
      hereSince: 0,
    }
    holder.here = holder.home
    return holder
  }

  private legit(): SimEvent {
    const r = this.rng
    // People sleep: very little legitimate traffic between midnight and 6 a.m.
    if (crHour(this.clock) < 6 && r.chance(0.85)) {
      this.clock += 20 * MINUTE
      return this.next()
    }
    const h = r.pick(this.holders)
    if (r.chance(0.0015)) return this.bigOneOffPurchase(h)
    if (r.chance(0.0008)) return this.travellerWithNewPhone(h)
    if (r.chance(0.003)) return this.legitTransfer(h)
    const merchant = weightedMerchant(r)
    const amount = roundTo(r.logNormal(merchant.median * h.spend, 0.5), 50)
    if (merchant.channel !== 'ecommerce') this.maybeTravel(h)
    const city = h.here
    let country = merchant.channel === 'ecommerce' ? (r.chance(0.08) ? 'US' : 'CR') : city.country
    if (merchant.channel === 'ecommerce' && country === 'US' && merchant.mcc === '4900') country = 'CR'
    const device = merchant.channel === 'ecommerce' ? (r.chance(0.04) ? newDevice(r) : r.pick(h.devices)) : undefined
    h.legitCount += 1
    // Some customers changed their number or SIM in the last two days: a normal purchase must not trip sim_swap
    const phone = r.chance(0.004) ? r.int(1, 47) : undefined
    return this.event(h, this.clock, merchant, amount, country, merchant.channel === 'ecommerce' ? undefined : city, device, null, null, phone)
  }

  /** Owners do travel (a weekend in Liberia, a flight to Miami), but only as fast as a car or a plane. */
  private maybeTravel(h: Cardholder): void {
    const r = this.rng
    const roll = r.next()
    const dest = roll < 0.03 ? r.pick(CR_CITIES) : roll < 0.035 ? r.pick(ABROAD) : h.here === h.home ? null : h.home
    if (!dest || dest === h.here) return
    const hoursNeeded = haversineKm(h.here, dest) / (dest.country === 'CR' && h.here.country === 'CR' ? 70 : 500) + 1
    if (this.clock - h.hereSince < hoursNeeded * 3_600_000) return
    h.here = dest
    h.hereSince = this.clock
  }

  /** Legitimate but unusual: a once-a-year electronics purchase. Keeps the false-positive rate honest. */
  private bigOneOffPurchase(h: Cardholder): SimEvent {
    h.legitCount += 1
    const amount = roundTo(this.rng.logNormal(ELECTRONICS.median, 0.4), 1000)
    return this.event(h, this.clock, ELECTRONICS, amount, 'CR', h.home, undefined, null)
  }

  /** Legitimate noise: a real traveller who just got a new phone buys online from another country (mostly small amounts). */
  private travellerWithNewPhone(h: Cardholder): SimEvent {
    const r = this.rng
    h.legitCount += 1
    const place = r.pick(ABROAD)
    const big = r.chance(0.1)
    const amount = big ? roundTo(r.int(100_000, 250_000), 500) : roundTo(r.logNormal(18_000 * h.spend, 0.5), 50)
    const shop = r.chance(0.5) ? pickMerchant('4121') : pickMerchant('5999')
    const device = newDevice(r)
    h.devices.push(device)
    const phone = r.chance(0.3) ? r.int(1, 47) : undefined
    return this.event(h, this.clock, shop, amount, place.country, undefined, device, null, null, phone)
  }

  /** Legitimate noise: an ordinary online transfer (SINPE-style, MCC 4829) from a known device. */
  private legitTransfer(h: Cardholder): SimEvent {
    const r = this.rng
    h.legitCount += 1
    const amount = roundTo(r.logNormal(35_000 * h.spend, 0.6), 500)
    const phone = r.chance(0.15) ? r.int(1, 47) : undefined
    return this.event(h, this.clock, pickMerchant('4829'), amount, 'CR', undefined, r.pick(h.devices), null, null, phone)
  }

  // ------------------------------------------------------------------- attacks

  private startAttack(): void {
    const r = this.rng
    const victims = this.holders.filter((h) => h.legitCount >= 6 && !h.attacked)
    if (victims.length === 0) return
    const h = r.pick(victims)
    h.attacked = true
    const scenario = r.pick(SCENARIOS)
    const attackId = ++this.attacks
    const t0 = this.clock + r.int(1, 10) * MINUTE
    const fraud = (at: number, m: MerchantType, amount: number, country: string, city?: City, device?: string) =>
      this.schedule(at, (t) => this.event(h, t, m, amount, country, city, device, scenario, attackId))

    switch (scenario) {
      case 'card_testing': {
        const origin = r.pick(FRAUD_ORIGINS)
        const device = newDevice(r)
        const shop = { ...pickMerchant('5999'), name: 'Tienda digital' }
        let t = t0
        const tests = r.int(3, 5)
        for (let i = 0; i < tests; i++) {
          fraud(t, shop, r.int(1, 9) * 100, origin, undefined, device)
          t += r.int(20, 90) * 1000
        }
        fraud(t + r.int(60, 300) * 1000, shop, roundTo(r.int(80_000, 600_000), 500), origin, undefined, device)
        break
      }
      case 'account_takeover': {
        const origin = r.pick(FRAUD_ORIGINS)
        const device = newDevice(r)
        const mcc = r.pick(['5999', '6051', '4829', '5732'])
        const m = { ...pickMerchant(mcc), channel: 'ecommerce' as Channel }
        const typical = 18_000 * h.spend
        const count = r.int(1, 3)
        for (let i = 0; i < count; i++) {
          // About a third of attackers probe first with a modest purchase before cashing out
          const probe = i === 0 && count > 1 && r.chance(0.35)
          const amount = probe ? roundTo(r.int(15_000, 60_000), 500) : roundTo(Math.max(150_000, typical * r.int(8, 25)), 500)
          fraud(t0 + i * r.int(2, 8) * MINUTE, probe ? pickMerchant('5999') : m, amount, origin, undefined, device)
        }
        break
      }
      case 'sim_swap': {
        // The fraudster ports the victim's number, enrolls a new phone, then moves money out at night (SINPE-style, MCC 4829)
        const device = newDevice(r)
        const transfer = pickMerchant('4829')
        const night = nextNight(t0, r.int(0, 4))
        const swappedAgo = r.int(1, 30) + r.next()
        const count = r.int(1, 3)
        const small = r.chance(0.25)
        for (let i = 0; i < count; i++) {
          const at = night + i * r.int(2, 9) * MINUTE
          const amount = small ? roundTo(r.int(60_000, 95_000), 500) : roundTo(r.int(150_000, 800_000), 5_000)
          const hoursAgo = Math.round((swappedAgo + (at - t0) / 3_600_000) * 10) / 10
          this.schedule(at, (t) => this.event(h, t, transfer, amount, 'CR', undefined, device, scenario, attackId, hoursAgo))
        }
        break
      }
      case 'cloned_card': {
        // The real owner buys at home; minutes later the clone is used far away.
        const supermarket = pickMerchant('5411')
        this.schedule(t0, (t) => {
          h.legitCount += 1
          return this.event(h, t, supermarket, roundTo(r.logNormal(18_000 * h.spend, 0.4), 50), 'CR', h.home, undefined, null)
        })
        const far = [...CR_CITIES, ...ABROAD].filter((c) => haversineKm(c, h.home) > 150)
        const place = r.pick(far)
        const atm = pickMerchant('6011')
        const t1 = t0 + r.int(5, 40) * MINUTE
        fraud(t1, atm, roundTo(r.int(100_000, 400_000), 5_000), place.country, place)
        if (r.chance(0.5)) fraud(t1 + r.int(3, 10) * MINUTE, atm, roundTo(r.int(100_000, 250_000), 5_000), place.country, place)
        break
      }
      case 'stolen_card_spree': {
        const shops = ['5411', '5651', '5541', '5912', '5251'].map(pickMerchant)
        const count = r.int(6, 9)
        let t = t0
        for (let i = 0; i < count; i++) {
          fraud(t, r.pick(shops), roundTo(r.int(15_000, 90_000), 50), 'CR', h.home)
          t += r.int(30, 90) * 1000
        }
        break
      }
      case 'night_atm': {
        const atm = pickMerchant('6011')
        const night = nextNight(t0, r.int(1, 3))
        const count = r.int(2, 3)
        for (let i = 0; i < count; i++) {
          fraud(night + i * r.int(3, 8) * MINUTE, atm, roundTo(r.int(150_000, 250_000), 5_000), 'CR', h.home)
        }
        break
      }
      case 'structuring': {
        // Several withdrawals each just under the (illustrative) reporting threshold, spread over a few hours
        const atm = pickMerchant('6011')
        const reportingCrc = THRESHOLDS.structuring.reportingUsd * SIM_USD_CRC
        const count = r.int(3, 5)
        let t = t0
        for (let i = 0; i < count; i++) {
          const amount = Math.round(reportingCrc * (r.int(850, 950) / 1000))
          fraud(t, atm, amount, 'CR', h.home)
          t += r.int(20, 120) * MINUTE
        }
        break
      }
    }
  }

  private schedule(at: number, build: (at: number) => SimEvent): void {
    this.pending.push({ at, build })
    this.pending.sort((a, b) => a.at - b.at)
  }

  // ------------------------------------------------------------------- helpers

  private event(
    h: Cardholder,
    at: number,
    merchant: MerchantType,
    amount: number,
    country: string,
    city: City | undefined,
    deviceId: string | undefined,
    scenario: Scenario | null,
    attackId: number | null = null,
    phoneChangedHoursAgo?: number,
  ): SimEvent {
    this.seq += 1
    const r = this.rng
    const tx: Transaction = {
      id: `txn_${this.seq.toString(36).padStart(6, '0')}`,
      cardId: h.id,
      amount,
      currency: 'CRC',
      timestamp: new Date(at).toISOString(),
      channel: merchant.channel,
      merchant: { name: merchant.name, mcc: merchant.mcc },
      country,
    }
    if (city && scenario === null) {
      h.here = city
      h.hereSince = at
    }
    if (city) {
      tx.location = { lat: city.lat + (r.next() - 0.5) * 0.04, lon: city.lon + (r.next() - 0.5) * 0.04, city: city.name }
    }
    if (deviceId) tx.deviceId = deviceId
    if (phoneChangedHoursAgo !== undefined) tx.phoneChangedHoursAgo = phoneChangedHoursAgo
    return { tx, fraud: scenario !== null, scenario, attackId, last4: h.last4 }
  }
}

function crHour(ms: number): number {
  return (new Date(ms).getUTCHours() + 18) % 24
}

/** Epoch ms of the next occurrence of `hour`:00 Costa Rica time after `from`. */
function nextNight(from: number, hour: number): number {
  const d = new Date(from)
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour + 6, 0, 0)
  while (t <= from) t += 24 * 60 * MINUTE
  return t
}

function weightedCity(r: Random, cities: readonly City[], weights: readonly number[]): City {
  const total = weights.reduce((a, b) => a + b, 0)
  let x = r.next() * total
  for (const [i, city] of cities.entries()) {
    x -= weights.at(i) ?? 0
    if (x <= 0) return city
  }
  return cities[0] as City
}

function weightedMerchant(r: Random): MerchantType {
  const total = MERCHANTS.reduce((a, m) => a + m.weight, 0)
  let x = r.next() * total
  for (const m of MERCHANTS) {
    x -= m.weight
    if (x <= 0) return m
  }
  return MERCHANTS[0] as MerchantType
}

const EXTRA = new Map<string, MerchantType>([
  ['6051', { name: 'Casa de cambio cripto', mcc: '6051', channel: 'ecommerce', median: 100_000, weight: 0 }],
  ['4829', { name: 'Envío de dinero', mcc: '4829', channel: 'ecommerce', median: 100_000, weight: 0 }],
  ['5732', ELECTRONICS],
])

function pickMerchant(mcc: string): MerchantType {
  const m = MERCHANTS.find((x) => x.mcc === mcc) ?? EXTRA.get(mcc)
  if (!m) throw new Error(`unknown mcc ${mcc}`)
  return m
}

function newDevice(r: Random): string {
  return `dev_${r.int(0, 0xffffff).toString(16)}`
}
