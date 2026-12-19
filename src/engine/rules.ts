import { IDENTITY_THRESHOLDS } from '../identity/thresholds.js'
import { costaRicaHour, haversineKm } from './geo.js'
import type { CardProfile } from './profile.js'
import type { RuleHit, RuleId, Transaction } from './types.js'

export const THRESHOLDS = {
  review: 40,
  block: 70,
  velocity: { windowMin: 10, warnCount: 4, highCount: 6, blockCount: 8 },
  amount: { minHistory: 5, zScore: 3 },
  // Short trips are capped at road/domestic-flight speed (door to door), long ones at airliner speed
  travel: { minKm: 100, shortTripKm: 1000, maxKmhShort: 250, maxKmhLong: 900, lookbackHours: 24 },
  cardTesting: { microCrc: 1_000, windowMin: 15, minMicro: 3, cashOutCrc: 50_000 },
  newCountry: { minHistory: 3, bigAbroadCrc: 200_000 },
  night: { fromHour: 0, toHour: 5, bigCrc: 150_000, atmCashCrc: 100_000 },
  newDevice: { minHistory: 3, bigCrc: 100_000 },
  // AML "structuring": several payments just under a reporting threshold. The threshold is configurable
  // and illustrative (not a statement of any specific regulation); it is converted with the live USD/CRC rate.
  structuring: { reportingUsd: 10_000, bandFrom: 0.8, bandTo: 1, windowHours: 24, reviewCount: 3, blockCount: 4, reviewPoints: 60, blockPoints: 75 },
  // Account takeover: a new device AND a new place, close in time, followed by a high-value or risky payment.
  // farKm: a "new city" only counts when it is at least this far from the last in-person purchase.
  accountTakeover: { windowMin: 30, minHistory: 3, farKm: 300, bigCrc: 100_000, partialMinCrc: 25_000, fullPoints: 70, partialPoints: 45 },
  // SIM swap: relies on the optional `phoneChangedHoursAgo` field supplied by the bank. Absent = rule does nothing.
  simSwap: { withinHours: 48, bigCrc: 100_000, transferMcc: '4829', points: 65, newDevicePoints: 80 },
  // Identity (authentication) engine: see src/identity. Same review/block bands as above.
  identity: IDENTITY_THRESHOLDS,
} as const

/** Rules whose points are replaced (not added to) when the key rule fires, so one cause is never counted twice. */
export const SUPERSEDED_BY: Readonly<Record<string, readonly RuleId[]>> = {
  // account_takeover already prices "new device" and "new place": drop their separate points
  account_takeover: ['new_device', 'new_country'],
  // a SIM-swap transfer is already "risky by nature": the rule's own 65 points include that
  sim_swap: ['risky_merchant'],
}

/** True when an amount sits in [bandFrom, bandTo) of the reporting threshold (80% to 99.99%). */
export function isNearReporting(amountCrc: number, usdToCrc: number): boolean {
  const { reportingUsd, bandFrom, bandTo } = THRESHOLDS.structuring
  const reporting = reportingUsd * usdToCrc
  return amountCrc >= reporting * bandFrom && amountCrc < reporting * bandTo
}

/** Merchant categories that fraudsters favour because value leaves quickly. */
export const RISKY_MCC: Readonly<Record<string, string>> = {
  '7995': 'apuestas y casinos',
  '6051': 'criptomonedas y cuasi-efectivo',
  '4829': 'envío de dinero',
  '5967': 'ventas directas por internet',
}
const RISKY_MCC_EN = new Map(
  Object.entries({ '7995': 'gambling and casinos', '6051': 'crypto and quasi-cash', '4829': 'money transfers', '5967': 'online direct marketing' }),
)

export interface RuleContext {
  tx: Transaction
  profile: CardProfile
  at: number
  amountCrc: number
  /** Exchange rate in force for this evaluation. */
  usdToCrc: number
}

export interface Rule {
  id: RuleId
  description: string
  descriptionEn: string
  evaluate(ctx: RuleContext): RuleHit | null
}

const crc = (n: number) => `₡${Math.round(n).toLocaleString('es-CR')}`
const crcEn = (n: number) => `₡${Math.round(n).toLocaleString('en-US')}`

const COUNTRY_NAMES = new Map(
  Object.entries({
    CR: 'Costa Rica', US: 'Estados Unidos', PA: 'Panamá', NI: 'Nicaragua', MX: 'México', CO: 'Colombia',
    NG: 'Nigeria', RO: 'Rumania', VN: 'Vietnam', BR: 'Brasil', RU: 'Rusia', CN: 'China',
  }),
)
const countryName = (code: string) => COUNTRY_NAMES.get(code) ?? code
const COUNTRY_NAMES_EN = new Map(
  Object.entries({
    CR: 'Costa Rica', US: 'the United States', PA: 'Panama', NI: 'Nicaragua', MX: 'Mexico', CO: 'Colombia',
    NG: 'Nigeria', RO: 'Romania', VN: 'Vietnam', BR: 'Brazil', RU: 'Russia', CN: 'China',
  }),
)
const countryNameEn = (code: string) => COUNTRY_NAMES_EN.get(code) ?? code

const velocity: Rule = {
  id: 'velocity',
  description: 'Muchas transacciones de la misma tarjeta en pocos minutos.',
  descriptionEn: 'Many transactions on the same card within a few minutes.',
  evaluate({ profile, at }) {
    const { windowMin, warnCount, highCount, blockCount } = THRESHOLDS.velocity
    const since = at - windowMin * 60_000
    const count = profile.recent.filter((r) => r.at >= since).length + 1
    const points = count >= blockCount ? 75 : count >= highCount ? 60 : count >= warnCount ? 40 : 0
    if (points === 0) return null
    return {
      rule: 'velocity',
      points,
      reason: `${count} transacciones en ${windowMin} minutos`,
      reasonEn: `${count} transactions in ${windowMin} minutes`,
    }
  },
}

const amountAnomaly: Rule = {
  id: 'amount_anomaly',
  description: 'Monto muy por encima de lo que esta tarjeta gasta normalmente (puntaje z en escala logarítmica).',
  descriptionEn: 'An amount far above what this card usually spends (z-score on a log scale).',
  evaluate({ profile, amountCrc }) {
    const stats = profile.logAmount
    if (stats.count < THRESHOLDS.amount.minHistory) return null
    const z = stats.zScore(Math.log(amountCrc))
    if (z < THRESHOLDS.amount.zScore) return null
    const typical = Math.exp(stats.mean)
    const points = Math.round(Math.min(45, 25 + (z - THRESHOLDS.amount.zScore) * 6))
    return {
      rule: 'amount_anomaly',
      points,
      reason: `Monto ${crc(amountCrc)} es ${(amountCrc / typical).toLocaleString('es-CR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} veces el gasto típico (${crc(typical)})`,
      reasonEn: `Amount ${crcEn(amountCrc)} is ${(amountCrc / typical).toFixed(1)} times the usual spend (${crcEn(typical)})`,
    }
  },
}

const impossibleTravel: Rule = {
  id: 'impossible_travel',
  description: 'Dos compras presenciales tan lejos y tan seguidas que nadie podría viajar entre ellas.',
  descriptionEn: 'Two in-person purchases so far apart and so close in time that nobody could travel between them.',
  evaluate({ tx, profile, at }) {
    const last = profile.lastPresent
    if (!tx.location || tx.channel === 'ecommerce' || !last) return null
    const { minKm, shortTripKm, maxKmhShort, maxKmhLong, lookbackHours } = THRESHOLDS.travel
    const hours = (at - last.at) / 3_600_000
    if (hours < 0 || hours > lookbackHours) return null
    const km = haversineKm(last, tx.location)
    if (km < minKm) return null
    const kmh = km / Math.max(hours, 1 / 60)
    if (kmh <= (km < shortTripKm ? maxKmhShort : maxKmhLong)) return null
    const minutes = Math.round(hours * 60)
    return {
      rule: 'impossible_travel',
      points: 50,
      reason: `Compra en ${tx.location.city ?? countryName(tx.country)} ${minutes} min después de una en ${last.city ?? 'otra ciudad'} (${Math.round(km)} km, ${Math.round(kmh)} km/h)`,
      reasonEn: `Purchase in ${tx.location.city ?? countryNameEn(tx.country)} ${minutes} min after one in ${last.city ?? 'another city'} (${Math.round(km)} km, ${Math.round(kmh)} km/h)`,
    }
  },
}

const cardTesting: Rule = {
  id: 'card_testing',
  description: 'Cobros diminutos seguidos para probar si una tarjeta robada funciona, y luego un cobro grande.',
  descriptionEn: 'Tiny back-to-back charges to test whether a stolen card works, followed by a big one.',
  evaluate({ profile, at, amountCrc }) {
    const { microCrc, windowMin, minMicro, cashOutCrc } = THRESHOLDS.cardTesting
    const since = at - windowMin * 60_000
    const micro = profile.recent.filter((r) => r.at >= since && r.amountCrc < microCrc).length
    if (amountCrc >= cashOutCrc && micro >= minMicro) {
      return {
        rule: 'card_testing',
        points: 55,
        reason: `Cobro de ${crc(amountCrc)} justo después de ${micro} cobros de prueba menores a ${crc(microCrc)}`,
        reasonEn: `${crcEn(amountCrc)} charge right after ${micro} test charges under ${crcEn(microCrc)}`,
      }
    }
    if (amountCrc < microCrc && micro + 1 >= minMicro) {
      return {
        rule: 'card_testing',
        points: 40,
        reason: `${micro + 1} cobros menores a ${crc(microCrc)} en ${windowMin} minutos`,
        reasonEn: `${micro + 1} charges under ${crcEn(microCrc)} in ${windowMin} minutes`,
      }
    }
    return null
  },
}

const newCountry: Rule = {
  id: 'new_country',
  description: 'Primera transacción de la tarjeta en un país donde nunca se ha usado.',
  descriptionEn: 'The card’s first transaction in a country where it has never been used.',
  evaluate({ tx, profile, amountCrc }) {
    if (profile.approvedCount < THRESHOLDS.newCountry.minHistory || profile.countries.has(tx.country)) return null
    const big = tx.channel === 'ecommerce' && amountCrc >= THRESHOLDS.newCountry.bigAbroadCrc
    return {
      rule: 'new_country',
      points: big ? 30 : 20,
      reason: big
        ? `Primera compra en línea desde ${countryName(tx.country)}, por ${crc(amountCrc)}`
        : `Primera vez que la tarjeta se usa en ${countryName(tx.country)}`,
      reasonEn: big
        ? `First online purchase from ${countryNameEn(tx.country)}, for ${crcEn(amountCrc)}`
        : `First time the card is used in ${countryNameEn(tx.country)}`,
    }
  },
}

const nightCash: Rule = {
  id: 'night_cash',
  description: 'Retiro en cajero o compra grande de madrugada (hora de Costa Rica).',
  descriptionEn: 'An ATM withdrawal or a big purchase in the small hours (Costa Rica time).',
  evaluate({ tx, amountCrc }) {
    const { fromHour, toHour, bigCrc, atmCashCrc } = THRESHOLDS.night
    const hour = costaRicaHour(tx.timestamp)
    if (hour < fromHour || hour >= toHour) return null
    const hh = String(hour).padStart(2, '0')
    const at = `a las ${hh}:00 de la madrugada`
    const atEn = `at ${hh}:00 a.m.`
    if (tx.channel === 'atm' && amountCrc >= atmCashCrc) {
      return {
        rule: 'night_cash',
        points: 40,
        reason: `Retiro de ${crc(amountCrc)} en cajero ${at}`,
        reasonEn: `${crcEn(amountCrc)} ATM withdrawal ${atEn}`,
      }
    }
    if (tx.channel === 'atm' || amountCrc >= bigCrc) {
      const atm = tx.channel === 'atm'
      return {
        rule: 'night_cash',
        points: 15,
        reason: `${atm ? 'Retiro en cajero' : 'Compra grande'} ${at}`,
        reasonEn: `${atm ? 'ATM withdrawal' : 'Big purchase'} ${atEn}`,
      }
    }
    return null
  },
}

const riskyMerchant: Rule = {
  id: 'risky_merchant',
  description: 'Comercio de una categoría donde el dinero sale rápido y es difícil de recuperar.',
  descriptionEn: 'A merchant category where money leaves fast and is hard to recover.',
  evaluate({ tx }) {
    const label = RISKY_MCC[tx.merchant.mcc]
    if (!label) return null
    return {
      rule: 'risky_merchant',
      points: 15,
      reason: `Comercio de ${label} (MCC ${tx.merchant.mcc})`,
      reasonEn: `${RISKY_MCC_EN.get(tx.merchant.mcc) ?? label} merchant (MCC ${tx.merchant.mcc})`,
    }
  },
}

const newDevice: Rule = {
  id: 'new_device',
  description: 'Compra en línea grande desde un dispositivo que la tarjeta nunca había usado.',
  descriptionEn: 'A big online purchase from a device this card has never used.',
  evaluate({ tx, profile, amountCrc }) {
    if (tx.channel !== 'ecommerce' || !tx.deviceId) return null
    if (profile.devices.size === 0 || profile.approvedCount < THRESHOLDS.newDevice.minHistory) return null
    if (profile.devices.has(tx.deviceId) || amountCrc < THRESHOLDS.newDevice.bigCrc) return null
    return {
      rule: 'new_device',
      points: 15,
      reason: `Dispositivo nuevo para una compra de ${crc(amountCrc)}`,
      reasonEn: `New device for a ${crcEn(amountCrc)} purchase`,
    }
  },
}

const structuring: Rule = {
  id: 'structuring',
  description: 'Varios pagos de la misma tarjeta, cada uno justo por debajo de un umbral de reporte configurable, en 24 horas (posible fraccionamiento).',
  descriptionEn: 'Several payments on the same card, each just under a configurable reporting threshold, within 24 hours (possible structuring).',
  evaluate({ profile, at, amountCrc, usdToCrc }) {
    const { reportingUsd, bandFrom, windowHours, reviewCount, blockCount, reviewPoints, blockPoints } = THRESHOLDS.structuring
    if (!isNearReporting(amountCrc, usdToCrc)) return null
    const since = at - windowHours * 3_600_000
    const count = profile.nearReporting.filter((t) => t >= since).length + 1
    if (count < reviewCount) return null
    const reporting = reportingUsd * usdToCrc
    const pct = Math.round(bandFrom * 100)
    return {
      rule: 'structuring',
      points: count >= blockCount ? blockPoints : reviewPoints,
      reason: `${count} pagos en ${windowHours} horas, cada uno entre ${pct}% y 99,99% del umbral de reporte (${crc(reporting)})`,
      reasonEn: `${count} payments in ${windowHours} hours, each between ${pct}% and 99.99% of the reporting threshold (${crcEn(reporting)})`,
    }
  },
}

/** Is this device new for a card that has an established history? Shared by new_device, account_takeover and sim_swap. */
function isNewDevice(tx: Transaction, profile: CardProfile, minHistory: number): boolean {
  return Boolean(tx.deviceId) && profile.devices.size > 0 && profile.approvedCount >= minHistory && !profile.devices.has(tx.deviceId ?? '')
}

/** "New place" for this attempt: a country the card never used, or a new city far from the last in-person purchase. */
function newPlace(ctx: RuleContext): { place: boolean; label: string; labelEn: string } {
  const { tx, profile } = ctx
  const { minHistory, farKm } = THRESHOLDS.accountTakeover
  if (profile.approvedCount < minHistory) return { place: false, label: '', labelEn: '' }
  if (!profile.countries.has(tx.country)) return { place: true, label: countryName(tx.country), labelEn: countryNameEn(tx.country) }
  const last = profile.lastPresent
  if (tx.location && tx.channel !== 'ecommerce' && last && tx.location.city && tx.location.city !== last.city && haversineKm(last, tx.location) >= farKm) {
    return { place: true, label: tx.location.city, labelEn: tx.location.city }
  }
  return { place: false, label: '', labelEn: '' }
}

/** What this attempt adds to the account-takeover picture. The engine stores it so later attempts in the window can see it. */
export function accountSignals(ctx: RuleContext): { device: boolean; place: boolean } {
  return { device: isNewDevice(ctx.tx, ctx.profile, THRESHOLDS.accountTakeover.minHistory), place: newPlace(ctx).place }
}

const accountTakeover: Rule = {
  id: 'account_takeover',
  description: 'Dispositivo nuevo y lugar nuevo (país o ciudad lejana) en pocos minutos, seguidos de un pago grande o de comercio de riesgo: la tarjeta parece en manos de otra persona.',
  descriptionEn: 'A new device and a new place (country or distant city) within minutes, followed by a big or risky payment: the account looks to be in someone else’s hands.',
  evaluate(ctx) {
    const { tx, profile, at, amountCrc } = ctx
    const { windowMin, bigCrc, partialMinCrc, fullPoints, partialPoints } = THRESHOLDS.accountTakeover
    const now = accountSignals(ctx)
    const since = at - windowMin * 60_000
    const past = profile.signals.filter((s) => s.at >= since)
    const device = now.device || past.some((s) => s.device)
    const place = now.place || past.some((s) => s.place)
    const risky = amountCrc >= bigCrc || tx.merchant.mcc in RISKY_MCC
    // New device is the anchor: a traveller paying abroad from their usual phone is not flagged here
    // The anchor is "new device AND new place". A new device with only a big payment stays with new_device
    // (15 points), which would otherwise never fire.
    if (!device || !place) return null
    // Without the third signal (big or risky payment) a non-trivial payment is needed, so a ₡3,000 ride in Miami on a new phone passes
    if (!risky && amountCrc < partialMinCrc) return null
    const where = newPlace(ctx)
    const full = risky
    const parts = [device ? 'dispositivo nuevo' : '', place ? 'lugar nuevo' : '', risky ? 'pago grande o de riesgo' : ''].filter(Boolean)
    const partsEn = [device ? 'new device' : '', place ? 'new place' : '', risky ? 'big or risky payment' : ''].filter(Boolean)
    return {
      rule: 'account_takeover',
      points: full ? fullPoints : partialPoints,
      reason: `Posible toma de cuenta: ${parts.join(' + ')} en ${windowMin} min${where.place ? ` (${where.label})` : ''}, por ${crc(amountCrc)}`,
      reasonEn: `Possible account takeover: ${partsEn.join(' + ')} within ${windowMin} min${where.place ? ` (${where.labelEn})` : ''}, for ${crcEn(amountCrc)}`,
    }
  },
}

const simSwap: Rule = {
  id: 'sim_swap',
  description: 'El banco informa que el número de teléfono o la SIM del cliente cambió hace 48 horas o menos, y ahora hay una transferencia o un pago grande (posible intercepción de códigos de un solo uso).',
  descriptionEn: 'The bank reports the customer’s phone number or SIM changed 48 hours ago or less, and now there is a transfer or a big payment (possible interception of one-time codes).',
  evaluate({ tx, profile, amountCrc }) {
    const { withinHours, bigCrc, transferMcc, points, newDevicePoints } = THRESHOLDS.simSwap
    const hours = tx.phoneChangedHoursAgo
    if (hours === undefined || hours > withinHours) return null
    if (tx.merchant.mcc !== transferMcc && amountCrc < bigCrc) return null
    const newDev = isNewDevice(tx, profile, THRESHOLDS.newDevice.minHistory)
    const h = Math.round(hours * 10) / 10
    return {
      rule: 'sim_swap',
      points: newDev ? newDevicePoints : points,
      reason: `Teléfono o SIM cambiado hace ${h} h, ahora ${tx.merchant.mcc === transferMcc ? 'una transferencia' : 'un pago'} de ${crc(amountCrc)}${newDev ? ' desde un dispositivo nuevo' : ''}`,
      reasonEn: `Phone or SIM changed ${h} h ago, now ${tx.merchant.mcc === transferMcc ? 'a transfer' : 'a payment'} of ${crcEn(amountCrc)}${newDev ? ' from a new device' : ''}`,
    }
  },
}

export const RULES: readonly Rule[] = [
  velocity,
  amountAnomaly,
  impossibleTravel,
  cardTesting,
  newCountry,
  nightCash,
  riskyMerchant,
  newDevice,
  structuring,
  accountTakeover,
  simSwap,
]
