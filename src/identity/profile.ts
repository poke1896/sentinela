import { IDENTITY_THRESHOLDS } from './thresholds.js'

const { maxEventsPerWindow, maxCountriesPerUser } = IDENTITY_THRESHOLDS.limits

/** Keeps the newest `max` items of a time-ordered list and drops anything older than `cutoff`. */
function trim<T>(items: T[], cutoff: number, at: (item: T) => number): T[] {
  const firstLive = items.findIndex((i) => at(i) >= cutoff)
  const live = firstLive === -1 ? [] : firstLive === 0 ? items : items.slice(firstLive)
  return live.length > maxEventsPerWindow ? live.slice(-maxEventsPerWindow) : live
}

export interface LastSuccess {
  at: number
  country: string
}

/** Behavioural memory per account. Only aggregates and timestamps: no passwords, no tokens. */
export class UserProfile {
  /** Password failures (the password stage was not passed). */
  passwordFailures: number[] = []
  /** MFA prompts that were denied or went unanswered. */
  mfaDenied: number[] = []
  /** Service-ticket (SPN) requests made by this account. */
  spnRequests: number[] = []
  readonly countries = new Set<string>()
  approvedSuccesses = 0
  lastSuccess: LastSuccess | undefined

  prune(now: number, windowMs: number): void {
    const cutoff = now - windowMs
    this.passwordFailures = trim(this.passwordFailures, cutoff, (t) => t)
    this.mfaDenied = trim(this.mfaDenied, cutoff, (t) => t)
    this.spnRequests = trim(this.spnRequests, cutoff, (t) => t)
  }

  learnCountry(country: string): void {
    if (this.countries.size < maxCountriesPerUser) this.countries.add(country)
  }
}

export interface IpFailure {
  at: number
  user: string
}

/** Failures seen from one source address (or one network), to spot one source hitting many accounts. */
export class SourceProfile {
  failures: IpFailure[] = []

  prune(now: number, windowMs: number): void {
    this.failures = trim(this.failures, now - windowMs, (f) => f.at)
  }

  distinctUsers(since: number): number {
    return new Set(this.failures.filter((f) => f.at >= since).map((f) => f.user)).size
  }
}

/** Bounded least-recently-used map: a flood of random keys cannot grow memory without limit. */
export class LruStore<T> {
  private readonly map = new Map<string, T>()

  constructor(
    private readonly max: number,
    private readonly make: () => T,
  ) {}

  get(key: string): T {
    let value = this.map.get(key)
    if (value) {
      this.map.delete(key)
    } else {
      value = this.make()
      if (this.map.size >= this.max) {
        const oldest = this.map.keys().next().value
        if (oldest !== undefined) this.map.delete(oldest)
      }
    }
    this.map.set(key, value)
    return value
  }

  peek(key: string): T | undefined {
    return this.map.get(key)
  }

  get size(): number {
    return this.map.size
  }
}
