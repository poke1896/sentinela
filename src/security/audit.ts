import { createHash } from 'node:crypto'

/**
 * Tamper-evident audit log: a hash chain kept in memory.
 *
 * Each entry commits to the previous one, so changing, deleting or reordering any retained entry
 * breaks every hash after it. The chain is bounded (MAX_ENTRIES); when the oldest entry is dropped,
 * `anchor` moves to the dropped entry's hash, so the retained window still verifies on its own.
 * Limitation: an attacker who controls the whole process can rewrite the chain and the anchor; for
 * stronger guarantees publish the latest hash to an external, append-only store.
 *
 * Entries never hold personal data: `subject` is a tokenised card id, a random applicant reference or a keyed hash of an account name.
 */

export const GENESIS_HASH = '0'.repeat(64)
export const MAX_ENTRIES = 2_000

export type AuditKind = 'tx_decision' | 'credit_decision' | 'auth_decision'

export interface AuditEntry {
  seq: number
  /** ISO 8601 timestamp (UTC). */
  at: string
  kind: AuditKind
  subject: string
  decision: string
  score: number
  prevHash: string
  hash: string
}

export type AuditInput = Pick<AuditEntry, 'kind' | 'subject' | 'decision' | 'score'>

/**
 * Canonical JSON used for hashing: objects have their keys sorted (recursively, by UTF-16 code unit
 * order, i.e. the default `Array.prototype.sort`), arrays keep their order, there is no whitespace,
 * and primitives use `JSON.stringify` formatting. A browser can reproduce it with this exact function.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return `{${Object.entries(obj)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

/** hash = sha256hex(prevHash + '|' + canonicalJson(entry without its `hash` field)). */
export function hashEntry(entry: Omit<AuditEntry, 'hash'>): string {
  return createHash('sha256').update(`${entry.prevHash}|${canonicalJson(entry)}`).digest('hex')
}

export interface Verification {
  ok: boolean
  checked: number
  /** `seq` of the first entry that does not match, or null. */
  brokenAt: number | null
}

/** Recomputes the chain from `anchor`. Pure: works on any copy of the data. */
export function verifyChain(anchor: string, entries: readonly AuditEntry[]): Verification {
  let prev = anchor
  let checked = 0
  for (const entry of entries) {
    const { hash, ...rest } = entry
    if (entry.prevHash !== prev || hashEntry(rest) !== hash) return { ok: false, checked, brokenAt: entry.seq }
    prev = hash
    checked += 1
  }
  return { ok: true, checked, brokenAt: null }
}

export class AuditLog {
  private items: AuditEntry[] = []
  private nextSeq = 1
  private anchorHash = GENESIS_HASH

  constructor(
    private readonly maxEntries = MAX_ENTRIES,
    private readonly now: () => Date = () => new Date(),
  ) {}

  append(input: AuditInput): AuditEntry {
    const last = this.items.at(-1)
    const base = {
      seq: this.nextSeq,
      at: this.now().toISOString(),
      kind: input.kind,
      subject: input.subject,
      decision: input.decision,
      score: input.score,
      prevHash: last ? last.hash : this.anchorHash,
    }
    const entry: AuditEntry = { ...base, hash: hashEntry(base) }
    this.nextSeq += 1
    this.items.push(entry)
    while (this.items.length > this.maxEntries) {
      const dropped = this.items.shift()
      if (dropped) this.anchorHash = dropped.hash
    }
    return entry
  }

  /** Hash the oldest retained entry chains from (genesis until something is trimmed). */
  get anchor(): string {
    return this.anchorHash
  }

  get size(): number {
    return this.items.length
  }

  /** The newest `limit` entries, oldest first. */
  tail(limit: number): AuditEntry[] {
    return this.items.slice(-Math.max(0, limit))
  }

  verify(): Verification {
    return verifyChain(this.anchorHash, this.items)
  }
}
