/**
 * Thresholds of the identity (authentication) engine. Kept in a file of its own so `engine/rules.ts` can expose
 * them under `THRESHOLDS.identity` without a circular import. More points = more risk; the decision bands
 * (review / block) are the same as the card-fraud engine.
 *
 * Defensive and illustrative: the numbers are starting points for a bank's own tuning, not a vendor or regulator claim.
 */
export const IDENTITY_THRESHOLDS = {
  /** Many DISTINCT users failing from one source in a short window (password spraying). */
  passwordSpray: { windowMin: 30, ipReviewUsers: 5, ipBlockUsers: 10, asnReviewUsers: 15, asnBlockUsers: 30, reviewPoints: 45, blockPoints: 75 },
  /** Many failures on ONE user in a short window (password guessing). */
  bruteForce: { windowMin: 10, reviewFailures: 5, blockFailures: 10, reviewPoints: 40, blockPoints: 70 },
  /** Repeated MFA prompts denied/ignored, then one accepted (push bombing). */
  mfaFatigue: { windowMin: 15, deniedBeforePass: 3, deniedWhileOngoing: 5, passPoints: 75, ongoingPoints: 45 },
  /** Two successes for one user in places too far apart for the elapsed time. */
  impossibleTravel: { minKm: 500, maxKmh: 900, lookbackHours: 24, points: 60, privilegedPoints: 75 },
  /** A normal user account asking for many service tickets (SPNs) over Kerberos. */
  kerberoasting: { windowMin: 10, reviewRequests: 5, blockRequests: 10, reviewPoints: 55, blockPoints: 75 },
  /** Privileged or service account falling back to NTLM when Kerberos is expected. */
  ntlmDowngrade: { successPoints: 55, failurePoints: 35 },
  /** Privileged or service account signing in from a country never seen for it. */
  newCountryPrivileged: { minHistory: 3, points: 55 },
  /** A service account with an interactive success on a new device. */
  serviceAccountInteractive: { points: 65 },
  /** Caps that keep the in-memory profiles bounded when someone floods the endpoint. */
  limits: { maxUsers: 50_000, maxIps: 50_000, maxAsns: 5_000, maxEventsPerWindow: 200, maxCountriesPerUser: 64 },
} as const
