import { z } from 'zod'

/** ISO-4217 currencies accepted by the API. Amounts are normalised to colones (CRC) for scoring. */
export const Currency = z.enum(['CRC', 'USD'])
export type Currency = z.infer<typeof Currency>

/** Channel where the card was used. Card-present channels carry a physical location. */
export const Channel = z.enum(['pos', 'atm', 'ecommerce'])
export type Channel = z.infer<typeof Channel>

/** Strict: unknown keys are rejected (422), so a caller cannot smuggle server-owned fields such as `decision` or `score`. */
export const TransactionSchema = z.strictObject({
  id: z.string().min(1).max(64),
  cardId: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/, 'cardId must be 4-64 url-safe characters'),
  /** Positive amount in minor-unit-free decimal form (e.g. 15250.5). */
  amount: z.number().positive().max(1_000_000_000),
  currency: Currency,
  /** ISO 8601 timestamp with offset. */
  timestamp: z.iso.datetime({ offset: true }),
  channel: Channel,
  merchant: z.strictObject({
    name: z.string().min(1).max(120),
    /** ISO-18245 merchant category code. */
    mcc: z.string().regex(/^\d{4}$/),
  }),
  /** ISO-3166 alpha-2 country of the merchant / terminal. */
  country: z.string().regex(/^[A-Z]{2}$/),
  location: z
    .strictObject({
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      city: z.string().max(80).optional(),
    })
    .optional(),
  deviceId: z.string().max(128).optional(),
  /**
   * The bank's own signal: hours since the customer's phone number / SIM was last changed. Optional;
   * when absent, the `sim_swap` rule does nothing. A recent change is a common way to intercept
   * one-time codes.
   */
  phoneChangedHoursAgo: z.number().min(0).max(87_600).optional(),
})
export type Transaction = z.infer<typeof TransactionSchema>

export type Decision = 'approve' | 'review' | 'block'

export interface RuleHit {
  rule: RuleId
  points: number
  /** Human readable explanation, in Spanish, shown to the fraud analyst. */
  reason: string
  /** The same explanation in English. */
  reasonEn: string
}

export interface Assessment {
  transactionId: string
  cardId: string
  score: number
  decision: Decision
  hits: RuleHit[]
  amountCrc: number
  evaluatedAt: string
}

export const RULE_IDS = [
  'velocity',
  'amount_anomaly',
  'impossible_travel',
  'card_testing',
  'new_country',
  'night_cash',
  'risky_merchant',
  'new_device',
  'structuring',
  'account_takeover',
  'sim_swap',
] as const
export type RuleId = (typeof RULE_IDS)[number]
