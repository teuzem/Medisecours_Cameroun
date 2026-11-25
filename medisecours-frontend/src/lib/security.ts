import api from '@/api/axios'
import { deviceSignalHeaders } from '@/lib/deviceFingerprint'

/** Types et accès API du centre de sécurité du compte. */

export type SecurityAccount = {
  authProvider: 'local' | 'google'
  emailVerified: boolean
  type: string
}

export type MfaFactorInfo = {
  id: number
  friendlyName: string
  createdAt: string
  lastUsedAt: string | null
}

export type MfaStatus = {
  enabled: boolean
  factors: MfaFactorInfo[]
  passkeys: number
  recoveryCodes: { remaining: number; generatedAt: string | null }
}

export type SecuritySettings = {
  loginNotifications: boolean
  newDeviceAlerts: boolean
  sessionTimeoutMinutes: number
  requireMfaForSensitive: boolean
  backupCodesGeneratedAt?: string | null
  emailProofEnabled: boolean
  mailLocked: boolean
  advancedProtection: boolean
  recoveryEmail: string | null
  recoveryEmailVerified: boolean
}

export type SecurityOverview = {
  account: SecurityAccount
  mfa: MfaStatus
  settings: SecuritySettings
}

export type PasskeyInfo = {
  id: number
  keyName: string
  deviceType: string | null
  backedUp: boolean
  createdAt: string
  lastUsedAt: string | null
}

export type SecuritySession = {
  family: string
  browser: string | null
  browserVersion: string | null
  os: string | null
  osVersion: string | null
  deviceType: string | null
  deviceModel: string | null
  deviceLabel: string
  deviceFingerprint: string | null
  engine: string | null
  ipAddress: string | null
  city: string | null
  country: string | null
  countryCode: string | null
  locationLabel: string | null
  userAgent: string | null
  createdAt: string
  lastActiveAt: string
  expiresAt: string
  isTrusted: boolean
  isCurrent: boolean
}

export type AuditEntry = {
  id: number
  action: string
  ipAddress: string | null
  deviceLabel: string
  deviceType: string
  browser: string | null
  browserVersion: string | null
  os: string | null
  osVersion: string | null
  deviceModel: string | null
  deviceFingerprint: string | null
  locationLabel: string | null
  userAgent: string | null
  metadata: Record<string, unknown>
  createdAt: string
}

export type MfaChallengePayload = {
  mfaRequired: true
  mfaTicket: string
  mfaExpiresAt: number
  mfaMethods: {
    totp: { id: number; friendlyName: string }[]
    passkey: boolean
    recovery: boolean
    email: boolean
  }
}

export function isMfaChallenge(data: unknown): data is MfaChallengePayload {
  return Boolean(data && typeof data === 'object' && (data as MfaChallengePayload).mfaRequired === true && typeof (data as MfaChallengePayload).mfaTicket === 'string')
}

export async function fetchOverview(): Promise<SecurityOverview> {
  const { data } = await api.get<SecurityOverview>('/api/security/overview')
  return data
}

export async function fetchSettings(): Promise<SecuritySettings> {
  const { data } = await api.get<{ settings: SecuritySettings }>('/api/security/settings')
  return data.settings
}

export async function updateSettings(patch: Partial<SecuritySettings>): Promise<SecuritySettings> {
  const { data } = await api.patch<{ settings: SecuritySettings }>('/api/security/settings', patch, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data.settings
}

export async function enrollTotp(friendlyName: string): Promise<{ id: number; secret: string; uri: string; issuer: string; accountName: string }> {
  const { data } = await api.post('/api/security/mfa/enroll', { friendlyName }, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data
}

export async function confirmTotpFactor(factorId: number, code: string): Promise<void> {
  await api.post(`/api/security/mfa/factors/${factorId}/verify`, { code }, {
    headers: { 'Content-Type': 'application/json' },
  })
}

export async function deleteTotpFactor(factorId: number, proof: { password?: string; code?: string; method?: string }): Promise<{ ok: boolean; mfaEnabled: boolean }> {
  const { data } = await api.delete(`/api/security/mfa/factors/${factorId}`, {
    headers: { 'Content-Type': 'application/json' },
    data: proof,
  })
  return data
}

export async function sendEmailProofCode(): Promise<{ sent: boolean }> {
  const { data } = await api.post('/api/security/mfa/email-proof', {})
  return data
}

export async function fetchRecoveryCodes(): Promise<{ remaining: number; generatedAt: string | null }> {
  const { data } = await api.get('/api/security/recovery-codes')
  return data
}

export async function generateRecoveryCodes(proof: { password?: string; code?: string; method?: string }): Promise<{ codes: string[]; generatedAt: string; remaining: number }> {
  const { data } = await api.post('/api/security/recovery-codes', proof, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data
}

export async function fetchPasskeys(): Promise<PasskeyInfo[]> {
  const { data } = await api.get<{ passkeys: PasskeyInfo[] }>('/api/security/passkeys')
  return data.passkeys
}

export async function passkeyRegistrationOptions(): Promise<{ options: Record<string, unknown>; challengeTicket: string }> {
  const { data } = await api.post('/api/security/passkeys/options', {})
  return data
}

export async function confirmPasskeyRegistration(challengeTicket: string, response: unknown, keyName: string): Promise<PasskeyInfo> {
  const { data } = await api.post('/api/security/passkeys/verify', { challengeTicket, response, keyName }, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data.passkey
}

export async function deletePasskey(passkeyId: number, proof: { password?: string; code?: string; method?: string }): Promise<{ ok: boolean; mfaEnabled: boolean }> {
  const { data } = await api.delete(`/api/security/passkeys/${passkeyId}`, {
    headers: { 'Content-Type': 'application/json' },
    data: proof,
  })
  return data
}

export async function fetchSessions(): Promise<SecuritySession[]> {
  const { data } = await api.get<{ sessions: SecuritySession[] }>('/api/security/sessions')
  return data.sessions
}

export async function revokeSession(family: string): Promise<void> {
  await api.delete(`/api/security/sessions/${family}`)
}

export async function revokeOtherSessions(): Promise<number> {
  const { data } = await api.post<{ revoked: number }>('/api/security/sessions/revoke-others')
  return data.revoked
}

export async function setSessionTrusted(family: string, trusted: boolean): Promise<void> {
  await api.patch(`/api/security/sessions/${family}/trust`, { trusted }, {
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Active/désactive la protection avancée du compte (programme façon Google Advanced Protection). */
export async function setAdvancedProtection(enabled: boolean, proof: ProofPayload): Promise<{ ok: boolean; advancedProtection: boolean; settings: SecuritySettings }> {
  const { data } = await api.post('/api/security/advanced/protection', { enabled, ...proof }, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data
}

/** Enregistre (ou remplace) l'email de récupération et envoie le code de vérification si l'envoi est déverrouillé. */
export async function setRecoveryEmail(email: string, proof: ProofPayload): Promise<{ ok: boolean; registered: boolean; pendingVerification: boolean; sent: boolean; mailLocked: boolean; settings: SecuritySettings }> {
  const { data } = await api.post('/api/security/advanced/recovery-email', { email, ...proof }, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data
}

export async function verifyRecoveryEmailCode(code: string): Promise<{ ok: boolean; verified: boolean; settings: SecuritySettings }> {
  const { data } = await api.post('/api/security/advanced/recovery-email/verify', { code }, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data
}

/** Renvoie le code à 6 chiffres à l'adresse de récupération en attente. */
export async function resendRecoveryEmailCode(): Promise<{ ok: boolean; sent: boolean; mailLocked: boolean }> {
  const { data } = await api.post('/api/security/advanced/recovery-email/resend', {}, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data
}

/** Retire l'email de récupération (preuve requise). */
export async function deleteRecoveryEmail(proof: ProofPayload): Promise<{ ok: boolean; settings: SecuritySettings }> {
  const { data } = await api.delete('/api/security/advanced/recovery-email', {
    headers: { 'Content-Type': 'application/json' },
    data: proof,
  })
  return data
}

export type ProofPayload = { password?: string; code?: string; method?: string }

export async function fetchAuditLog(limit = 10, offset = 0): Promise<{ items: AuditEntry[]; total: number; limit: number; offset: number }> {
  const { data } = await api.get('/api/security/audit-log', { params: { limit, offset } })
  return data
}

/** Vérifie un code MFA à la connexion. Retourne la session émise. */
export async function verifyMfaLogin(payload: {
  ticket: string
  code: string
  method: 'totp' | 'recovery' | 'email'
  factorId?: number
  trustDevice?: boolean
}): Promise<{ token: string; user: unknown; mfaVerified: boolean }> {
  const { data } = await api.post('/api/auth/mfa/verify', payload, {
    headers: { 'Content-Type': 'application/json', ...await deviceSignalHeaders() },
  })
  return data
}

/** Renvoie un code à 6 chiffres par email pour la session MFA en attente. */
export async function sendMfaEmailCode(ticket: string): Promise<{ sent: boolean }> {
  const { data } = await api.post('/api/auth/mfa/email-code', { ticket }, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data
}

export async function fetchLoginPasskeyOptions(ticket?: string): Promise<{ options: Record<string, unknown>; challengeTicket: string; mode: string }> {
  const { data } = await api.post('/api/auth/mfa/passkey-options', ticket ? { ticket } : {}, {
    headers: { 'Content-Type': 'application/json' },
  })
  return data
}

export async function verifyLoginPasskey(challengeTicket: string, response: unknown): Promise<{ token: string; user: unknown; mfaVerified: boolean }> {
  const { data } = await api.post('/api/auth/mfa/passkey-verify', { challengeTicket, response }, {
    headers: { 'Content-Type': 'application/json', ...await deviceSignalHeaders() },
  })
  return data
}
