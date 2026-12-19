import { haversineKm } from '../engine/geo.js'
import { COUNTRY_CENTROIDS } from './countries.js'
import type { SourceProfile, UserProfile } from './profile.js'
import { IDENTITY_THRESHOLDS as T } from './thresholds.js'
import type { AuthEvent, AuthHit, AuthRuleId } from './types.js'

export interface AuthRuleContext {
  event: AuthEvent
  /** Event time, epoch ms. */
  at: number
  user: UserProfile
  /** Failures seen from this source address. */
  ip: SourceProfile
  /** Failures seen from this autonomous system, when the event carries one. */
  asn: SourceProfile | undefined
}

export interface AuthRule {
  id: AuthRuleId
  description: string
  descriptionEn: string
  /** MITRE ATT&CK tactic and technique this behaviour is mapped to (names only; ids live in the code comments). */
  tactic: string
  tacticEn: string
  technique: string
  techniqueEn: string
  /** Points the rule can add, for the catalogue. */
  points: readonly number[]
  evaluate(ctx: AuthRuleContext): AuthHit | null
}

const MIN = 60_000
const HOUR = 3_600_000

/** True when the password stage failed (an MFA denial means the password was right). */
export const isPasswordFailure = (e: AuthEvent): boolean => e.outcome === 'failure' && e.mfa === 'none'
const isInteractiveProtocol = (e: AuthEvent): boolean => e.authProtocol === undefined || e.authProtocol === 'password' || e.authProtocol === 'oauth'

const countryLabel = new Map(
  Object.entries({ CR: 'Costa Rica', US: 'Estados Unidos', PA: 'Panamá', NI: 'Nicaragua', MX: 'México', CO: 'Colombia', ES: 'España', GB: 'Reino Unido', DE: 'Alemania', BR: 'Brasil', NG: 'Nigeria', RO: 'Rumania', VN: 'Vietnam', RU: 'Rusia', CN: 'China', IN: 'India' }),
)
const countryLabelEn = new Map(
  Object.entries({ CR: 'Costa Rica', US: 'the United States', PA: 'Panama', NI: 'Nicaragua', MX: 'Mexico', CO: 'Colombia', ES: 'Spain', GB: 'the United Kingdom', DE: 'Germany', BR: 'Brazil', NG: 'Nigeria', RO: 'Romania', VN: 'Vietnam', RU: 'Russia', CN: 'China', IN: 'India' }),
)
const es = (code: string) => countryLabel.get(code) ?? code
const en = (code: string) => countryLabelEn.get(code) ?? code

// T1110.003 Brute Force: Password Spraying (Credential Access)
const passwordSpray: AuthRule = {
  id: 'password_spray',
  description: 'Una misma dirección o red falla contra muchas cuentas distintas en pocos minutos: prueba pocas contraseñas comunes en todas.',
  descriptionEn: 'One address or network fails against many different accounts within minutes: a few common passwords tried on all of them.',
  tactic: 'Acceso a credenciales',
  tacticEn: 'Credential Access',
  technique: 'Rociado de contraseñas',
  techniqueEn: 'Password spraying',
  points: [T.passwordSpray.reviewPoints, T.passwordSpray.blockPoints],
  evaluate({ event, at, ip, asn }) {
    const c = T.passwordSpray
    const since = at - c.windowMin * MIN
    const own = isPasswordFailure(event) ? 1 : 0
    const key = event.user.toLowerCase()
    const countWith = (p: SourceProfile): number => {
      const users = new Set(p.failures.filter((f) => f.at >= since).map((f) => f.user))
      if (own === 1) users.add(key)
      return users.size
    }
    const byIp = countWith(ip)
    const byAsn = asn ? countWith(asn) : 0
    const points = byIp >= c.ipBlockUsers || byAsn >= c.asnBlockUsers ? c.blockPoints : byIp >= c.ipReviewUsers || byAsn >= c.asnReviewUsers ? c.reviewPoints : 0
    if (points === 0) return null
    const viaIp = byIp >= c.ipReviewUsers
    const n = viaIp ? byIp : byAsn
    return {
      rule: 'password_spray',
      points,
      reason: `${n} cuentas distintas con fallos desde ${viaIp ? 'la misma dirección' : 'la misma red (ASN)'} en ${c.windowMin} minutos`,
      reasonEn: `${n} different accounts failing from the same ${viaIp ? 'address' : 'network (ASN)'} within ${c.windowMin} minutes`,
    }
  },
}

// T1110.001 Brute Force: Password Guessing (Credential Access)
const bruteForce: AuthRule = {
  id: 'brute_force',
  description: 'Muchos fallos seguidos contra una sola cuenta: alguien adivina su contraseña.',
  descriptionEn: 'Many failures in a row against one account: someone is guessing its password.',
  tactic: 'Acceso a credenciales',
  tacticEn: 'Credential Access',
  technique: 'Adivinación de contraseñas',
  techniqueEn: 'Password guessing',
  points: [T.bruteForce.reviewPoints, T.bruteForce.blockPoints],
  evaluate({ event, at, user }) {
    const c = T.bruteForce
    const since = at - c.windowMin * MIN
    const count = user.passwordFailures.filter((t) => t >= since).length + (isPasswordFailure(event) ? 1 : 0)
    const points = count >= c.blockFailures ? c.blockPoints : count >= c.reviewFailures ? c.reviewPoints : 0
    if (points === 0) return null
    return {
      rule: 'brute_force',
      points,
      reason: `${count} intentos fallidos contra la cuenta en ${c.windowMin} minutos`,
      reasonEn: `${count} failed attempts against the account within ${c.windowMin} minutes`,
    }
  },
}

// T1621 Multi-Factor Authentication Request Generation (Credential Access)
const mfaFatigue: AuthRule = {
  id: 'mfa_fatigue',
  description: 'Varias solicitudes de segundo factor rechazadas o ignoradas y luego una aceptada: la víctima cedió por cansancio.',
  descriptionEn: 'Several second-factor prompts denied or ignored and then one accepted: the victim gave in from fatigue.',
  tactic: 'Acceso a credenciales',
  tacticEn: 'Credential Access',
  technique: 'Bombardeo de solicitudes de segundo factor',
  techniqueEn: 'MFA prompt bombing',
  points: [T.mfaFatigue.ongoingPoints, T.mfaFatigue.passPoints],
  evaluate({ event, at, user }) {
    const c = T.mfaFatigue
    const since = at - c.windowMin * MIN
    const denied = user.mfaDenied.filter((t) => t >= since).length
    if (event.mfa === 'passed' && event.outcome === 'success' && denied >= c.deniedBeforePass) {
      return {
        rule: 'mfa_fatigue',
        points: c.passPoints,
        reason: `Segundo factor aceptado tras ${denied} solicitudes rechazadas en ${c.windowMin} minutos`,
        reasonEn: `Second factor accepted after ${denied} denied prompts within ${c.windowMin} minutes`,
      }
    }
    if (event.mfa === 'failed' && denied + 1 >= c.deniedWhileOngoing) {
      return {
        rule: 'mfa_fatigue',
        points: c.ongoingPoints,
        reason: `${denied + 1} solicitudes de segundo factor sin aprobar en ${c.windowMin} minutos`,
        reasonEn: `${denied + 1} second-factor prompts not approved within ${c.windowMin} minutes`,
      }
    }
    return null
  },
}

// T1078 Valid Accounts (Initial Access): a valid login that the owner cannot have made
const impossibleTravelLogin: AuthRule = {
  id: 'impossible_travel_login',
  description: 'Dos inicios de sesión exitosos de la misma cuenta en países tan lejanos que no hay forma de viajar entre ellos en ese tiempo.',
  descriptionEn: 'Two successful sign-ins of the same account in countries so far apart that nobody could travel between them in that time.',
  tactic: 'Acceso inicial',
  tacticEn: 'Initial Access',
  technique: 'Cuentas válidas usadas desde otro lugar',
  techniqueEn: 'Valid accounts used from elsewhere',
  points: [T.impossibleTravel.points, T.impossibleTravel.privilegedPoints],
  evaluate({ event, at, user }) {
    const c = T.impossibleTravel
    const last = user.lastSuccess
    if (event.outcome !== 'success' || !last || last.country === event.country) return null
    const elapsedH = (at - last.at) / HOUR
    if (elapsedH < 0 || elapsedH > c.lookbackHours) return null
    const from = COUNTRY_CENTROIDS[last.country]
    const to = COUNTRY_CENTROIDS[event.country]
    if (!from || !to) return null
    const km = haversineKm(from, to)
    if (km < c.minKm) return null
    // Guard against a zero gap: treat anything under a minute as one minute
    const kmh = km / Math.max(elapsedH, 1 / 60)
    if (kmh <= c.maxKmh) return null
    return {
      rule: 'impossible_travel_login',
      points: event.privileged || event.serviceAccount ? c.privilegedPoints : c.points,
      reason: `Acceso desde ${es(event.country)} a ${Math.round(elapsedH * 60)} min de otro desde ${es(last.country)} (${Math.round(km).toLocaleString('es-CR')} km, ${Math.round(kmh).toLocaleString('es-CR')} km/h)`,
      reasonEn: `Sign-in from ${en(event.country)} ${Math.round(elapsedH * 60)} min after one from ${en(last.country)} (${Math.round(km).toLocaleString('en-US')} km, ${Math.round(kmh).toLocaleString('en-US')} km/h)`,
    }
  },
}

// T1558.003 Steal or Forge Kerberos Tickets: Kerberoasting (Credential Access)
const kerberoastingSignal: AuthRule = {
  id: 'kerberoasting_signal',
  description: 'Una cuenta de usuario normal pide muchos tiquetes de servicio (SPN) por Kerberos en pocos minutos: así se obtienen hashes para descifrar fuera de línea.',
  descriptionEn: 'A normal user account requests many service tickets (SPNs) over Kerberos within minutes: the way hashes are collected for offline cracking.',
  tactic: 'Acceso a credenciales',
  tacticEn: 'Credential Access',
  technique: 'Kerberoasting (tiquetes de servicio)',
  techniqueEn: 'Kerberoasting (service tickets)',
  points: [T.kerberoasting.reviewPoints, T.kerberoasting.blockPoints],
  evaluate({ event, at, user }) {
    const c = T.kerberoasting
    if (event.serviceAccount || event.authProtocol !== 'kerberos' || event.spnRequested !== true) return null
    const since = at - c.windowMin * MIN
    const count = user.spnRequests.filter((t) => t >= since).length + 1
    const points = count >= c.blockRequests ? c.blockPoints : count >= c.reviewRequests ? c.reviewPoints : 0
    if (points === 0) return null
    return {
      rule: 'kerberoasting_signal',
      points,
      reason: `${count} tiquetes de servicio pedidos por una cuenta de usuario en ${c.windowMin} minutos`,
      reasonEn: `${count} service tickets requested by a user account within ${c.windowMin} minutes`,
    }
  },
}

// T1550 Use Alternate Authentication Material (Defense Evasion, Lateral Movement)
const ntlmDowngrade: AuthRule = {
  id: 'ntlm_downgrade',
  description: 'Una cuenta privilegiada o de servicio autentica con NTLM cuando se espera Kerberos: es la vía para reutilizar hashes robados.',
  descriptionEn: 'A privileged or service account authenticates with NTLM when Kerberos is expected: the path used to replay stolen hashes.',
  tactic: 'Movimiento lateral',
  tacticEn: 'Lateral Movement',
  technique: 'Uso de material de autenticación alterno',
  techniqueEn: 'Use of alternate authentication material',
  points: [T.ntlmDowngrade.failurePoints, T.ntlmDowngrade.successPoints],
  evaluate({ event }) {
    if (event.authProtocol !== 'ntlm' || !(event.privileged || event.serviceAccount)) return null
    const ok = event.outcome === 'success'
    return {
      rule: 'ntlm_downgrade',
      points: ok ? T.ntlmDowngrade.successPoints : T.ntlmDowngrade.failurePoints,
      reason: `Cuenta ${event.privileged ? 'privilegiada' : 'de servicio'} autenticó con NTLM en lugar de Kerberos`,
      reasonEn: `${event.privileged ? 'Privileged' : 'Service'} account authenticated with NTLM instead of Kerberos`,
    }
  },
}

// T1078 Valid Accounts (Persistence, Privilege Escalation)
const newCountryPrivileged: AuthRule = {
  id: 'new_country_privileged',
  description: 'Una cuenta privilegiada o de servicio inicia sesión desde un país donde nunca se había visto.',
  descriptionEn: 'A privileged or service account signs in from a country never seen for it.',
  tactic: 'Persistencia y escalamiento de privilegios',
  tacticEn: 'Persistence and Privilege Escalation',
  technique: 'Cuentas válidas con privilegios',
  techniqueEn: 'Valid privileged accounts',
  points: [T.newCountryPrivileged.points],
  evaluate({ event, user }) {
    const c = T.newCountryPrivileged
    if (event.outcome !== 'success' || !(event.privileged || event.serviceAccount)) return null
    if (user.approvedSuccesses < c.minHistory || user.countries.has(event.country)) return null
    return {
      rule: 'new_country_privileged',
      points: c.points,
      reason: `Cuenta ${event.privileged ? 'privilegiada' : 'de servicio'} inició sesión desde ${es(event.country)}, un país nuevo para ella`,
      reasonEn: `${event.privileged ? 'Privileged' : 'Service'} account signed in from ${en(event.country)}, a country new to it`,
    }
  },
}

// T1078 Valid Accounts (Defense Evasion): service accounts are meant to run unattended
const serviceAccountInteractive: AuthRule = {
  id: 'service_account_interactive',
  description: 'Una cuenta de servicio inicia sesión de forma interactiva desde un dispositivo nuevo: estas cuentas no deberían usarla una persona.',
  descriptionEn: 'A service account signs in interactively from a new device: these accounts are not meant to be used by a person.',
  tactic: 'Evasión de defensas',
  tacticEn: 'Defense Evasion',
  technique: 'Cuenta de servicio usada de forma interactiva',
  techniqueEn: 'Service account used interactively',
  points: [T.serviceAccountInteractive.points],
  evaluate({ event }) {
    if (!event.serviceAccount || event.outcome !== 'success' || !event.newDevice || !isInteractiveProtocol(event)) return null
    return {
      rule: 'service_account_interactive',
      points: T.serviceAccountInteractive.points,
      reason: 'Inicio de sesión interactivo exitoso de una cuenta de servicio desde un dispositivo nuevo',
      reasonEn: 'Successful interactive sign-in of a service account from a new device',
    }
  },
}

export const AUTH_RULES: readonly AuthRule[] = [passwordSpray, bruteForce, mfaFatigue, impossibleTravelLogin, kerberoastingSignal, ntlmDowngrade, newCountryPrivileged, serviceAccountInteractive]
