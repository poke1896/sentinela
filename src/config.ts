import { z } from 'zod'

const csv = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  API_KEYS: z.string().optional(),
  MAX_CARDS: z.coerce.number().int().min(100).max(5_000_000).default(50_000),
  USD_CRC_FALLBACK: z.coerce.number().min(200).max(2000).default(450),
  EXCHANGE_RATE_URL: z.url().optional(),
  ALERT_WEBHOOK_URL: z.url().optional(),
  ALERT_WEBHOOK_SECRET: z.string().optional(),
  ALERT_WEBHOOK_FORMAT: z.enum(['json', 'slack']).default('json'),
})

export interface Config {
  env: 'development' | 'test' | 'production'
  port: number
  trustProxy: boolean
  /** Clients allowed to score transactions. Empty in development = open endpoint. */
  apiKeys: string[]
  maxCards: number
  usdCrcFallback: number
  exchangeRateUrl: string | undefined
  webhook: { url: string; secret: string | undefined; format: 'json' | 'slack' } | undefined
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = EnvSchema.parse(env)
  const apiKeys = csv(e.API_KEYS)
  if (apiKeys.some((k) => k.length < 24)) throw new Error('every API key must be at least 24 characters')
  return {
    env: e.NODE_ENV,
    port: e.PORT,
    trustProxy: e.TRUST_PROXY === 'true',
    apiKeys,
    maxCards: e.MAX_CARDS,
    usdCrcFallback: e.USD_CRC_FALLBACK,
    exchangeRateUrl: e.EXCHANGE_RATE_URL,
    webhook: e.ALERT_WEBHOOK_URL
      ? { url: e.ALERT_WEBHOOK_URL, secret: e.ALERT_WEBHOOK_SECRET, format: e.ALERT_WEBHOOK_FORMAT }
      : undefined,
  }
}
