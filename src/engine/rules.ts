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
} as const

/** Merchant categories that fraudsters favour because value leaves quickly. */
export const RISKY_MCC: Readonly<Record<string, string>> = {
  '7995': 'apuestas y casinos',
  '6051': 'criptomonedas y cuasi-efectivo',
  '4829': 'envío de dinero',
  '5967': 'ventas directas por internet',
}

export interface RuleContext {
  tx: Transaction
  profile: CardProfile
  at: number
  amountCrc: number
}

export interface Rule {
  id: RuleId
  description: string
  evaluate(ctx: RuleContext): RuleHit | null
}

const crc = (n: number) => `₡${Math.round(n).toLocaleString('es-CR')}`

const COUNTRY_NAMES = new Map(
  Object.entries({
    CR: 'Costa Rica', US: 'Estados Unidos', PA: 'Panamá', NI: 'Nicaragua', MX: 'México', CO: 'Colombia',
    NG: 'Nigeria', RO: 'Rumania', VN: 'Vietnam', BR: 'Brasil', RU: 'Rusia', CN: 'China',
  }),
)
const countryName = (code: string) => COUNTRY_NAMES.get(code) ?? code

const velocity: Rule = {
  id: 'velocity',
  description: 'Muchas transacciones de la misma tarjeta en pocos minutos.',
  evaluate({ profile, at }) {
    const { windowMin, warnCount, highCount, blockCount } = THRESHOLDS.velocity
    const since = at - windowMin * 60_000
    const count = profile.recent.filter((r) => r.at >= since).length + 1
    if (count >= blockCount) {
      return { rule: 'velocity', points: 75, reason: `${count} transacciones en ${windowMin} minutos` }
    }
    if (count >= highCount) {
      return { rule: 'velocity', points: 60, reason: `${count} transacciones en ${windowMin} minutos` }
    }
    if (count >= warnCount) {
      return { rule: 'velocity', points: 40, reason: `${count} transacciones en ${windowMin} minutos` }
    }
    return null
  },
}

const amountAnomaly: Rule = {
  id: 'amount_anomaly',
  description: 'Monto muy por encima de lo que esta tarjeta gasta normalmente (puntaje z en escala logarítmica).',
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
    }
  },
}

const impossibleTravel: Rule = {
  id: 'impossible_travel',
  description: 'Dos compras presenciales tan lejos y tan seguidas que nadie podría viajar entre ellas.',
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
    }
  },
}

const cardTesting: Rule = {
  id: 'card_testing',
  description: 'Cobros diminutos seguidos para probar si una tarjeta robada funciona, y luego un cobro grande.',
  evaluate({ profile, at, amountCrc }) {
    const { microCrc, windowMin, minMicro, cashOutCrc } = THRESHOLDS.cardTesting
    const since = at - windowMin * 60_000
    const micro = profile.recent.filter((r) => r.at >= since && r.amountCrc < microCrc).length
    if (amountCrc >= cashOutCrc && micro >= minMicro) {
      return {
        rule: 'card_testing',
        points: 55,
        reason: `Cobro de ${crc(amountCrc)} justo después de ${micro} cobros de prueba menores a ${crc(microCrc)}`,
      }
    }
    if (amountCrc < microCrc && micro + 1 >= minMicro) {
      return { rule: 'card_testing', points: 40, reason: `${micro + 1} cobros menores a ${crc(microCrc)} en ${windowMin} minutos` }
    }
    return null
  },
}

const newCountry: Rule = {
  id: 'new_country',
  description: 'Primera transacción de la tarjeta en un país donde nunca se ha usado.',
  evaluate({ tx, profile, amountCrc }) {
    if (profile.approvedCount < THRESHOLDS.newCountry.minHistory || profile.countries.has(tx.country)) return null
    const big = tx.channel === 'ecommerce' && amountCrc >= THRESHOLDS.newCountry.bigAbroadCrc
    return {
      rule: 'new_country',
      points: big ? 30 : 20,
      reason: big
        ? `Primera compra en línea desde ${countryName(tx.country)}, por ${crc(amountCrc)}`
        : `Primera vez que la tarjeta se usa en ${countryName(tx.country)}`,
    }
  },
}

const nightCash: Rule = {
  id: 'night_cash',
  description: 'Retiro en cajero o compra grande de madrugada (hora de Costa Rica).',
  evaluate({ tx, amountCrc }) {
    const { fromHour, toHour, bigCrc, atmCashCrc } = THRESHOLDS.night
    const hour = costaRicaHour(tx.timestamp)
    if (hour < fromHour || hour >= toHour) return null
    const at = `a las ${String(hour).padStart(2, '0')}:00 de la madrugada`
    if (tx.channel === 'atm' && amountCrc >= atmCashCrc) {
      return { rule: 'night_cash', points: 40, reason: `Retiro de ${crc(amountCrc)} en cajero ${at}` }
    }
    if (tx.channel === 'atm' || amountCrc >= bigCrc) {
      const what = tx.channel === 'atm' ? 'Retiro en cajero' : 'Compra grande'
      return { rule: 'night_cash', points: 15, reason: `${what} ${at}` }
    }
    return null
  },
}

const riskyMerchant: Rule = {
  id: 'risky_merchant',
  description: 'Comercio de una categoría donde el dinero sale rápido y es difícil de recuperar.',
  evaluate({ tx }) {
    const label = RISKY_MCC[tx.merchant.mcc]
    if (!label) return null
    return { rule: 'risky_merchant', points: 15, reason: `Comercio de ${label} (MCC ${tx.merchant.mcc})` }
  },
}

const newDevice: Rule = {
  id: 'new_device',
  description: 'Compra en línea grande desde un dispositivo que la tarjeta nunca había usado.',
  evaluate({ tx, profile, amountCrc }) {
    if (tx.channel !== 'ecommerce' || !tx.deviceId) return null
    if (profile.devices.size === 0 || profile.approvedCount < THRESHOLDS.newDevice.minHistory) return null
    if (profile.devices.has(tx.deviceId) || amountCrc < THRESHOLDS.newDevice.bigCrc) return null
    return { rule: 'new_device', points: 15, reason: `Dispositivo nuevo para una compra de ${crc(amountCrc)}` }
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
]
