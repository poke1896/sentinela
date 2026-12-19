import { z } from 'zod'

export const AuthOutcome = z.enum(['success', 'failure'])
export const MfaState = z.enum(['none', 'passed', 'failed'])
export const AuthProtocol = z.enum(['password', 'kerberos', 'ntlm', 'oauth'])

/**
 * One authentication event, as a bank's identity provider or domain controller log would report it.
 * Strict: unknown keys are rejected so a caller can never set server-owned fields (decision, points...).
 * `user` is restricted to a conservative alphabet (letters, digits and `_ . @ -`), which also keeps
 * injection payloads and control characters out of profiles, logs and the audit log.
 */
export const AuthEventSchema = z
  .object({
    user: z.string().regex(/^[A-Za-z0-9_.@-]{1,64}$/, 'user must be 1-64 characters from A-Z a-z 0-9 _ . @ -'),
    sourceIp: z.union([z.ipv4(), z.ipv6()]),
    /** ISO-3166 alpha-2 country the source address geolocates to. */
    country: z.string().regex(/^[A-Z]{2}$/),
    /** Autonomous system number of the source network. */
    asn: z.number().int().min(1).max(4_294_967_295).optional(),
    /** ISO 8601 time of the event; defaults to the server clock. */
    at: z.iso.datetime({ offset: true }).optional(),
    outcome: AuthOutcome,
    mfa: MfaState,
    newDevice: z.boolean(),
    privileged: z.boolean(),
    serviceAccount: z.boolean(),
    authProtocol: AuthProtocol.optional(),
    /** The event asked for a service ticket (a Kerberos service principal name). */
    spnRequested: z.boolean().optional(),
  })
  .strict()
export type AuthEvent = z.infer<typeof AuthEventSchema>

export type AuthDecision = 'approve' | 'review' | 'block'

export const AUTH_RULE_IDS = [
  'password_spray',
  'brute_force',
  'mfa_fatigue',
  'impossible_travel_login',
  'kerberoasting_signal',
  'ntlm_downgrade',
  'new_country_privileged',
  'service_account_interactive',
] as const
export type AuthRuleId = (typeof AUTH_RULE_IDS)[number]

export interface AuthHit {
  rule: AuthRuleId
  points: number
  /** Spanish explanation for the analyst. */
  reason: string
  /** The same explanation in English. */
  reasonEn: string
}

export interface AuthAssessment {
  user: string
  sourceIp: string
  score: number
  decision: AuthDecision
  hits: AuthHit[]
  evaluatedAt: string
}
