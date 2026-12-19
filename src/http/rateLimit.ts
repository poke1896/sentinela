import type { MiddlewareHandler } from 'hono'

/**
 * Fixed-window, in-memory rate limiter for the scoring and streaming
 * endpoints. Per-instance only: a multi-instance deployment would use a shared
 * store or an edge/WAF rule.
 */
export function rateLimit(options: {
  limit: number
  windowMs: number
  keyOf: (c: Parameters<MiddlewareHandler>[0]) => string
  now?: () => number
  /** Hard cap on tracked keys: past it the oldest keys are dropped, so spoofed keys cannot grow memory without limit. */
  maxKeys?: number
}): MiddlewareHandler {
  const maxKeys = options.maxKeys ?? 50_000
  const now = options.now ?? Date.now
  const hits = new Map<string, { count: number; resetAt: number }>()

  return async (c, next) => {
    const t = now()
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k)

    const key = options.keyOf(c)
    const entry = hits.get(key)
    const window = entry && entry.resetAt > t ? entry : { count: 0, resetAt: t + options.windowMs }
    window.count += 1
    hits.set(key, window)
    while (hits.size > maxKeys) {
      const oldest = hits.keys().next().value
      if (oldest === undefined) break
      hits.delete(oldest)
    }

    const remaining = Math.max(0, options.limit - window.count)
    c.header('RateLimit-Limit', String(options.limit))
    c.header('RateLimit-Remaining', String(remaining))
    if (window.count > options.limit) {
      c.header('Retry-After', String(Math.ceil((window.resetAt - t) / 1000)))
      return c.json({ error: 'rate_limited' }, 429)
    }
    await next()
  }
}
