import { z } from 'zod'

/**
 * Illustrative points scorecard for a personal loan. MORE points = MORE risk (same convention as the
 * fraud engine). The bins and weights are examples to show an explainable model, not calibrated on
 * real portfolio data.
 */

const MAX_CRC = 1_000_000_000_000

/** Strict: unknown keys are rejected (400), so a caller cannot set server-owned fields such as `decision` or `reference`. */
export const CreditRequestSchema = z.strictObject({
  age: z.number().int().min(18).max(80),
  monthlyIncomeCrc: z.number().positive().max(MAX_CRC),
  employment: z.enum(['salaried', 'self_employed', 'pensioner', 'informal']),
  monthsInJob: z.number().int().min(0).max(1_200),
  otherMonthlyDebtCrc: z.number().min(0).max(MAX_CRC),
  worstDelinquency24m: z.enum(['none', '1_30', '31_60', '61_90', '90_plus']),
  inquiries6m: z.number().int().min(0).max(1_000),
  activeLoans: z.number().int().min(0).max(1_000),
  cardUtilization: z.number().min(0).max(1.5),
  amountCrc: z.number().positive().max(MAX_CRC),
  termMonths: z.number().int().min(6).max(120),
  annualRatePct: z.number().min(1).max(60).default(18),
})
export type CreditRequest = z.infer<typeof CreditRequestSchema>

export type CreditDecision = 'approve' | 'review' | 'decline'

export interface ScorecardBin {
  label: string
  labelEn: string
  points: number
  /** Adverse-action style explanation, present on bins that add risk points. */
  reason?: string
  reasonEn?: string
}

export interface ScorecardCharacteristic {
  id: string
  label: string
  labelEn: string
  bins: readonly ScorecardBin[]
}

const bin = (label: string, labelEn: string, points: number, reason?: string, reasonEn?: string): ScorecardBin =>
  reason && reasonEn ? { label, labelEn, points, reason, reasonEn } : { label, labelEn, points }

export const SCORECARD: readonly ScorecardCharacteristic[] = [
  {
    id: 'dti',
    label: 'Relación deuda-ingreso',
    labelEn: 'Debt-to-income ratio',
    bins: [
      bin('20% o menos', '20% or less', 0),
      bin('Más de 20% hasta 30%', 'Over 20% up to 30%', 15, 'Relación deuda-ingreso entre 20% y 30%', 'Debt-to-income ratio between 20% and 30%'),
      bin('Más de 30% hasta 40%', 'Over 30% up to 40%', 35, 'Relación deuda-ingreso entre 30% y 40%', 'Debt-to-income ratio between 30% and 40%'),
      bin('Más de 40% hasta 50%', 'Over 40% up to 50%', 60, 'Relación deuda-ingreso entre 40% y 50%', 'Debt-to-income ratio between 40% and 50%'),
      bin('Más de 50%', 'Over 50%', 90, 'Relación deuda-ingreso mayor a 50%', 'Debt-to-income ratio above 50%'),
    ],
  },
  {
    id: 'delinquency',
    label: 'Peor atraso en 24 meses',
    labelEn: 'Worst delinquency in 24 months',
    bins: [
      bin('Sin atrasos', 'No delinquency', 0),
      bin('1 a 30 días', '1 to 30 days', 25, 'Atraso de 1–30 días en los últimos 24 meses', 'Delinquency of 1–30 days in the last 24 months'),
      bin('31 a 60 días', '31 to 60 days', 60, 'Atraso de 31–60 días en los últimos 24 meses', 'Delinquency of 31–60 days in the last 24 months'),
      bin('61 a 90 días', '61 to 90 days', 90, 'Atraso de 61–90 días en los últimos 24 meses', 'Delinquency of 61–90 days in the last 24 months'),
      bin('Más de 90 días', 'Over 90 days', 120, 'Atraso de más de 90 días en los últimos 24 meses', 'Delinquency of over 90 days in the last 24 months'),
    ],
  },
  {
    id: 'inquiries',
    label: 'Consultas de crédito en 6 meses',
    labelEn: 'Credit inquiries in 6 months',
    bins: [
      bin('0 a 1', '0 to 1', 0),
      bin('2 a 3', '2 to 3', 15, 'Entre 2 y 3 consultas de crédito en los últimos 6 meses', '2 to 3 credit inquiries in the last 6 months'),
      bin('4', '4', 30, '4 consultas de crédito en los últimos 6 meses', '4 credit inquiries in the last 6 months'),
      bin('5 o más', '5 or more', 45, '5 o más consultas de crédito en los últimos 6 meses', '5 or more credit inquiries in the last 6 months'),
    ],
  },
  {
    id: 'utilization',
    label: 'Uso de tarjetas de crédito',
    labelEn: 'Credit card utilisation',
    bins: [
      bin('30% o menos', '30% or less', 0),
      bin('Más de 30% hasta 60%', 'Over 30% up to 60%', 10, 'Uso de tarjetas entre 30% y 60% del límite', 'Card utilisation between 30% and 60% of the limit'),
      bin('Más de 60% hasta 90%', 'Over 60% up to 90%', 25, 'Uso de tarjetas entre 60% y 90% del límite', 'Card utilisation between 60% and 90% of the limit'),
      bin('Más de 90% hasta 100%', 'Over 90% up to 100%', 40, 'Uso de tarjetas entre 90% y 100% del límite', 'Card utilisation between 90% and 100% of the limit'),
      bin('Más de 100%', 'Over 100%', 50, 'Uso de tarjetas por encima del límite', 'Card utilisation above the limit'),
    ],
  },
  {
    id: 'monthsInJob',
    label: 'Antigüedad laboral',
    labelEn: 'Time in current job',
    bins: [
      bin('36 meses o más', '36 months or more', 0),
      bin('12 a 35 meses', '12 to 35 months', 10, 'Antigüedad laboral de 12 a 35 meses', 'Time in current job of 12 to 35 months'),
      bin('6 a 11 meses', '6 to 11 months', 25, 'Antigüedad laboral de 6 a 11 meses', 'Time in current job of 6 to 11 months'),
      bin('Menos de 6 meses', 'Under 6 months', 40, 'Antigüedad laboral menor a 6 meses', 'Time in current job under 6 months'),
    ],
  },
  {
    id: 'employment',
    label: 'Tipo de empleo',
    labelEn: 'Employment type',
    bins: [
      bin('Asalariado', 'Salaried', 0),
      bin('Pensionado', 'Pensioner', 5, 'Ingreso por pensión', 'Pension income'),
      bin('Independiente', 'Self-employed', 15, 'Ingreso como trabajador independiente', 'Self-employed income'),
      bin('Informal', 'Informal', 35, 'Ingreso informal, difícil de verificar', 'Informal income, hard to verify'),
    ],
  },
  {
    id: 'age',
    label: 'Edad',
    labelEn: 'Age',
    bins: [
      bin('18 a 24 años', '18 to 24 years', 25, 'Historial de vida crediticia corto (edad entre 18 y 24)', 'Short credit life (age 18 to 24)'),
      bin('25 a 29 años', '25 to 29 years', 10, 'Edad entre 25 y 29 años', 'Age 25 to 29'),
      bin('30 a 59 años', '30 to 59 years', 0),
      bin('60 a 69 años', '60 to 69 years', 10, 'Edad entre 60 y 69 años', 'Age 60 to 69'),
      bin('70 años o más', '70 years or more', 25, 'Edad de 70 años o más (plazo restante de ingresos)', 'Age 70 or more (remaining income horizon)'),
    ],
  },
  {
    id: 'activeLoans',
    label: 'Préstamos activos',
    labelEn: 'Active loans',
    bins: [
      bin('0 a 1', '0 to 1', 0),
      bin('2 a 3', '2 to 3', 10, 'Entre 2 y 3 préstamos activos', '2 to 3 active loans'),
      bin('4 a 5', '4 to 5', 20, 'Entre 4 y 5 préstamos activos', '4 to 5 active loans'),
      bin('6 o más', '6 or more', 30, '6 o más préstamos activos', '6 or more active loans'),
    ],
  },
]

/**
 * Log-odds scaling. `ln(odds_bad) = ln(BASE_ODDS) + (points - BASE_POINTS) * ln(2) / PDO`,
 * `PD = odds / (1 + odds)`. BASE_POINTS corresponds to a 2% probability of default and every
 * PDO points double the odds of default.
 */
const BASE_PD = 0.02
export const CREDIT_SCALING = {
  BASE_POINTS: 100,
  BASE_PD,
  BASE_ODDS: BASE_PD / (1 - BASE_PD),
  PDO: 40,
} as const

/** Decision bands on the probability of default (configurable, illustrative). */
export const CREDIT_BANDS = { approveBelow: 0.05, declineAbove: 0.15 } as const

/** Hard rules checked before the scorecard decides. */
export const CREDIT_KNOCKOUTS = { maxDti: 0.6, blockedDelinquency: '90_plus' } as const

export function probabilityOfDefault(points: number): number {
  const { BASE_POINTS, BASE_ODDS, PDO } = CREDIT_SCALING
  const odds = Math.exp(Math.log(BASE_ODDS) + ((points - BASE_POINTS) * Math.LN2) / PDO)
  return odds / (1 + odds)
}

/** French amortisation: cuota = P*r / (1 - (1+r)^-n), r = annual / 12 / 100. */
export function monthlyPayment(principal: number, annualRatePct: number, termMonths: number): number {
  const r = annualRatePct / 12 / 100
  return (principal * r) / (1 - Math.pow(1 + r, -termMonths))
}

/** Index of the first upper bound that `value` does not exceed (last bin when none does). */
const upTo = (value: number, bounds: readonly number[]): number => {
  const i = bounds.findIndex((b) => value <= b)
  return i === -1 ? bounds.length : i
}

const DELINQUENCY_ORDER = ['none', '1_30', '31_60', '61_90', '90_plus'] as const
const EMPLOYMENT_ORDER = ['salaried', 'pensioner', 'self_employed', 'informal'] as const

function binIndexes(req: CreditRequest, dti: number): Record<string, number> {
  const ageBin = req.age < 25 ? 0 : req.age < 30 ? 1 : req.age < 60 ? 2 : req.age < 70 ? 3 : 4
  return {
    dti: upTo(dti, [0.2, 0.3, 0.4, 0.5]),
    delinquency: DELINQUENCY_ORDER.indexOf(req.worstDelinquency24m),
    inquiries: req.inquiries6m <= 1 ? 0 : req.inquiries6m <= 3 ? 1 : req.inquiries6m === 4 ? 2 : 3,
    utilization: upTo(req.cardUtilization, [0.3, 0.6, 0.9, 1]),
    monthsInJob: req.monthsInJob >= 36 ? 0 : req.monthsInJob >= 12 ? 1 : req.monthsInJob >= 6 ? 2 : 3,
    employment: EMPLOYMENT_ORDER.indexOf(req.employment),
    age: ageBin,
    activeLoans: req.activeLoans <= 1 ? 0 : req.activeLoans <= 3 ? 1 : req.activeLoans <= 5 ? 2 : 3,
  }
}

export interface CreditResult {
  decision: CreditDecision
  probabilityOfDefault: number
  points: number
  monthlyPaymentCrc: number
  dti: number
  knockout: { reason: string; reasonEn: string } | null
  breakdown: { id: string; label: string; labelEn: string; bin: string; binEn: string; points: number; maxPoints: number }[]
  reasons: { reason: string; reasonEn: string; points: number }[]
  scaling: { basePoints: number; baseOdds: number; pdo: number }
}

const round = (n: number, digits: number) => {
  const f = 10 ** digits
  return Math.round(n * f) / f
}

export function scoreCredit(req: CreditRequest): CreditResult {
  const payment = monthlyPayment(req.amountCrc, req.annualRatePct, req.termMonths)
  const dti = (payment + req.otherMonthlyDebtCrc) / req.monthlyIncomeCrc
  const idx = binIndexes(req, dti)

  const breakdown = SCORECARD.map((c) => {
    const chosen = c.bins[idx[c.id] ?? 0] as ScorecardBin
    return {
      id: c.id,
      label: c.label,
      labelEn: c.labelEn,
      bin: chosen.label,
      binEn: chosen.labelEn,
      points: chosen.points,
      maxPoints: Math.max(...c.bins.map((b) => b.points)),
    }
  })
  const points = breakdown.reduce((sum, b) => sum + b.points, 0)

  const reasons = SCORECARD.map((c, i) => ({ bin: c.bins[idx[c.id] ?? 0] as ScorecardBin, order: i }))
    .filter((x) => x.bin.points > 0 && x.bin.reason && x.bin.reasonEn)
    .sort((a, b) => b.bin.points - a.bin.points || a.order - b.order)
    .slice(0, 3)
    .map((x) => ({ reason: x.bin.reason ?? '', reasonEn: x.bin.reasonEn ?? '', points: x.bin.points }))

  const pd = probabilityOfDefault(points)

  let knockout: CreditResult['knockout'] = null
  if (req.worstDelinquency24m === CREDIT_KNOCKOUTS.blockedDelinquency) {
    knockout = {
      reason: 'Atraso de más de 90 días en los últimos 24 meses: la política no permite aprobar',
      reasonEn: 'Delinquency of over 90 days in the last 24 months: policy does not allow approval',
    }
  } else if (dti > CREDIT_KNOCKOUTS.maxDti) {
    knockout = {
      reason: `Relación deuda-ingreso mayor a ${CREDIT_KNOCKOUTS.maxDti * 100}%: la política no permite aprobar`,
      reasonEn: `Debt-to-income ratio above ${CREDIT_KNOCKOUTS.maxDti * 100}%: policy does not allow approval`,
    }
  }

  const decision: CreditDecision = knockout
    ? 'decline'
    : pd < CREDIT_BANDS.approveBelow
      ? 'approve'
      : pd <= CREDIT_BANDS.declineAbove
        ? 'review'
        : 'decline'

  return {
    decision,
    probabilityOfDefault: round(pd, 4),
    points,
    monthlyPaymentCrc: round(payment, 2),
    dti: round(dti, 4),
    knockout,
    breakdown,
    reasons,
    scaling: { basePoints: CREDIT_SCALING.BASE_POINTS, baseOdds: CREDIT_SCALING.BASE_ODDS, pdo: CREDIT_SCALING.PDO },
  }
}
