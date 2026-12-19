import { RunningStats } from './stats.js'

export interface RecentTx {
  at: number
  amountCrc: number
}

export interface PresentLocation {
  at: number
  lat: number
  lon: number
  city: string | undefined
}

/** Behavioural memory kept per card. Only aggregates, never the full card number. */
export class CardProfile {
  readonly logAmount = new RunningStats()
  /** Attempts in the sliding window (including declined ones: attackers retry). */
  recent: RecentTx[] = []
  lastPresent: PresentLocation | undefined
  readonly countries = new Set<string>()
  readonly devices = new Set<string>()
  approvedCount = 0

  prune(now: number, windowMs: number): void {
    const cutoff = now - windowMs
    // recent is append-only in time order, so the expired prefix can be dropped
    const firstLive = this.recent.findIndex((r) => r.at >= cutoff)
    if (firstLive === -1) this.recent = []
    else if (firstLive > 0) this.recent = this.recent.slice(firstLive)
  }
}

export interface ProfileStore {
  get(cardId: string): CardProfile
  /** Read-only lookup: never creates a profile nor changes eviction order. */
  peek(cardId: string): CardProfile | undefined
  size(): number
}

/**
 * Bounded in-memory store with least-recently-used eviction, so an attacker sending
 * random card ids cannot grow memory without limit. Swap for Redis in a
 * multi-instance deployment (same interface).
 */
export class MemoryProfileStore implements ProfileStore {
  private readonly map = new Map<string, CardProfile>()

  constructor(private readonly maxCards = 50_000) {}

  get(cardId: string): CardProfile {
    let profile = this.map.get(cardId)
    if (profile) {
      this.map.delete(cardId) // re-insert to mark as most recently used
    } else {
      profile = new CardProfile()
      if (this.map.size >= this.maxCards) {
        const oldest = this.map.keys().next().value
        if (oldest !== undefined) this.map.delete(oldest)
      }
    }
    this.map.set(cardId, profile)
    return profile
  }

  peek(cardId: string): CardProfile | undefined {
    return this.map.get(cardId)
  }

  size(): number {
    return this.map.size
  }
}
