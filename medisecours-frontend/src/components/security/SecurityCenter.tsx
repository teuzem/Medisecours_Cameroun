'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import QRCode from 'qrcode'
import {
  Activity, AlertTriangle, AppWindow, Check, ChevronRight, Copy, Download, Fingerprint, KeyRound, LoaderCircle,
  LockKeyhole, MonitorSmartphone, Plus, ShieldCheck, ShieldX, Trash2, X, Laptop, Smartphone,
  ArrowLeft, RefreshCw, Mail, Info, BadgeCheck, MapPin, Clock3, Tablet,
} from 'lucide-react'

import { useToast } from '@/components/ui/Toast'
import SecurityShield from './SecurityShield'
import GlassCard from '@/components/ui/GlassCard'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import Modal from '@/components/ui/Modal'
import SectionHeader from '@/components/ui/SectionHeader'
import Toggle from '@/components/ui/Toggle'
import { useAuth } from '@/hooks/useAuth'
import { useWebSocket } from '@/hooks/useWebSocket'
import { apiErrorMessage } from '@/lib/apiError'
import {
  confirmTotpFactor, deletePasskey, deleteTotpFactor, enrollTotp, fetchAuditLog, fetchOverview,
  fetchPasskeys, fetchRecoveryCodes, fetchSessions, generateRecoveryCodes, revokeOtherSessions, revokeSession,
  sendEmailProofCode, setSessionTrusted, updateSettings, passkeyRegistrationOptions, confirmPasskeyRegistration,
  setAdvancedProtection, setRecoveryEmail, verifyRecoveryEmailCode, resendRecoveryEmailCode, deleteRecoveryEmail,
  type AuditEntry, type PasskeyInfo, type SecurityOverview, type SecuritySession, type SecuritySettings,
} from '@/lib/security'
import { registerPasskey } from '@/lib/webauthn'
import { useWebAuthnSupported } from '@/hooks/useWebAuthnSupported'
import PushNotificationsSettings from '@/components/settings/PushNotificationsSettings'
import DangerZone from './DangerZone'
import TrustedDevicesCard from './TrustedDevicesCard'

type Locale = 'fr' | 'en'

function formatDate(value: string | null | undefined, locale: Locale, withTime = true): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date)
}

function deviceIcon(deviceType: string | null) {
  if (deviceType === 'mobile') return Smartphone
  if (deviceType === 'tablet') return Tablet
  return Laptop
}

/* ── Score de sécurité ─────────────────────────────────────────────────── */

function SecurityScore({ overview }: { overview: SecurityOverview }) {
  const { t } = useTranslation()
  const { account, mfa, settings } = overview

  const checks = useMemo(() => [
    { key: 'emailVerified', done: account.emailVerified, points: 10 },
    { key: 'totpEnabled', done: mfa.factors.length > 0, points: 25 },
    { key: 'passkeyRegistered', done: mfa.passkeys > 0, points: 20 },
    { key: 'recoveryCodes', done: mfa.recoveryCodes.remaining > 0, points: 15 },
    { key: 'sensitiveProtection', done: settings.requireMfaForSensitive, points: 10 },
    { key: 'loginAlerts', done: settings.loginNotifications || settings.newDeviceAlerts, points: 10 },
    { key: 'advancedProtection', done: settings.advancedProtection, points: 10 },
  ], [account, mfa, settings])

  const score = checks.reduce((total, check) => total + (check.done ? check.points : 0), 0)
  const levelKey = score >= 80 ? 'levelExcellent' : score >= 60 ? 'levelGood' : score >= 40 ? 'levelFair' : 'levelWeak'
  const tone = score >= 80 ? '#059669' : score >= 60 ? '#1E3A5F' : score >= 40 ? '#334155' : '#dc2626'
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - score / 100)

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:gap-8">
        <div className="relative mx-auto shrink-0 sm:mx-0">
          <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label={t('security.score.title')}>
            <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--dashboard-surface-strong, #e4e4e7)" strokeWidth="12" />
            <circle
              cx="70" cy="70" r={radius} fill="none"
              stroke={tone} strokeWidth="12" strokeLinecap="round"
              strokeDasharray={circumference} strokeDashoffset={dashOffset}
              transform="rotate(-90 70 70)"
              style={{ transition: 'stroke-dashoffset 0.6s ease' }}
            />
            <text x="70" y="66" textAnchor="middle" fontFamily="var(--font-display)" fontWeight={700} fontSize="30" fill="var(--dashboard-text, #18181b)">{score}</text>
            <text x="70" y="88" textAnchor="middle" fontSize="10" fontWeight={600} fill="var(--dashboard-text-muted, #71717a)">{t('security.score.outOf')}</text>
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <SectionHeader title={t('security.score.title')} description={t('security.score.subtitle')} />
          <p className="mt-2 text-sm font-semibold" style={{ color: tone }}>{t(`security.score.${levelKey}`)}</p>
          <ul className="mt-3 grid gap-1.5 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
            {checks.map((check) => (
              <li key={check.key} className="flex items-center gap-1.5">
                <span
                  className={`grid h-4 w-4 shrink-0 place-items-center rounded-full ${check.done ? 'bg-mint-500 text-white' : 'border border-slate-300 text-transparent dark:border-slate-600'}`}
                  aria-hidden="true"
                >
                  <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
                </span>
                <span className={check.done ? '' : 'text-slate-400 dark:text-slate-500'}>{t(`security.score.${check.key}`)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </GlassCard>
  )
}

/* ── Modale de confirmation (preuve d'identité) ───────────────────────── */

type ProofRequest = {
  title: string
  description: string
  requirePassword?: boolean
  mfaRequired?: boolean
  emailProofAvailable: boolean
}

function ProofModal({
  request,
  onCancel,
  onConfirm,
}: {
  request: ProofRequest
  onCancel: () => void
  onConfirm: (proof: { password?: string; code?: string; method?: string }) => Promise<void>
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [sendingEmail, setSendingEmail] = useState(false)
  const [emailCodeSent, setEmailCodeSent] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setWorking(true)
    setError('')
    try {
      const method = code.replace(/-/g, '').length === 12 ? 'recovery' : emailCodeSent && /^\d{6}$/.test(code) ? 'email' : 'totp'
      await onConfirm({
        ...(password ? { password } : {}),
        ...(code ? { code: code.trim(), method } : {}),
      })
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.proof.mfaRequired')))
    } finally {
      setWorking(false)
    }
  }

  const sendEmailCode = async () => {
    setSendingEmail(true)
    setError('')
    try {
      await sendEmailProofCode()
      setEmailCodeSent(true)
      toast.success(t('security.proof.emailSent'))
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.loadError')))
    } finally {
      setSendingEmail(false)
    }
  }

  return (
    <Modal isOpen onClose={onCancel} title={request.title} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">{request.description}</p>

        {request.requirePassword !== false && (
          <div>
            <label htmlFor="proof-password" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t('security.proof.password')}
            </label>
            <input
              id="proof-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        )}

        {request.mfaRequired && (
          <>
            <div>
              <label htmlFor="proof-code" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('security.proof.codeTotp')}
              </label>
              <input
                id="proof-code"
                type="text"
                inputMode="text"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14))}
                placeholder="000000 / XXXX-XXXX-XXXX"
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-center font-mono text-sm tracking-[0.2em] text-slate-900 outline-none transition focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <p className="mt-1 text-[11px] text-slate-400">{t('security.proof.codeRecovery')}</p>
            </div>
            {request.emailProofAvailable && (
              <button
                type="button"
                onClick={sendEmailCode}
                disabled={sendingEmail}
                className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary-600 underline underline-offset-2 hover:text-primary-800 disabled:opacity-50 dark:text-mint-400"
              >
                {sendingEmail ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" aria-hidden="true" />}
                {emailCodeSent ? t('security.proof.emailSent') : t('security.proof.sendEmailCode')}
              </button>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={working}
            className="min-h-11 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {t('security.proof.cancel')}
          </button>
          <button
            type="submit"
            disabled={working || (request.mfaRequired ? code.trim() === '' && password === '' : false)}
            className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-500 px-4 text-sm font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {working ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <SecurityShield className="h-4 w-4" />}
            {t('security.proof.confirm')}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/* ── Carte double authentification (TOTP) ─────────────────────────────── */

function TwoFactorCard({ overview, onRefresh }: { overview: SecurityOverview; onRefresh: () => Promise<void> }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const locale = (i18n.language?.split('-')[0] === 'en' ? 'en' : 'fr') as Locale

  const [enrolling, setEnrolling] = useState(false)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [secret, setSecret] = useState('')
  const [factorId, setFactorId] = useState<number | null>(null)
  const [friendlyName, setFriendlyName] = useState('')
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [verifyCode, setVerifyCode] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [removeFactor, setRemoveFactor] = useState<{ id: number; friendlyName: string } | null>(null)

  const mfaEnabled = overview.mfa.enabled
  const factors = overview.mfa.factors

  const startEnroll = async () => {
    setWorking(true)
    setError('')
    try {
      const enrolled = await enrollTotp(friendlyName.trim())
      setFactorId(enrolled.id)
      setSecret(enrolled.secret)
      const dataUrl = await QRCode.toDataURL(enrolled.uri, {
        errorCorrectionLevel: 'M', margin: 1, width: 224,
        color: { dark: '#1E3A5F', light: '#FFFFFF' },
      })
      setQrDataUrl(dataUrl)
      setStep(1)
      setEnrolling(true)
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.loadError')))
    } finally {
      setWorking(false)
    }
  }

  const confirmEnrollment = async (event: React.FormEvent) => {
    event.preventDefault()
    if (factorId === null || verifyCode.length !== 6) return
    setWorking(true)
    setError('')
    try {
      await confirmTotpFactor(factorId, verifyCode)
      setStep(3)
      toast.success(t('security.twoFactor.enabledToast'))
      await onRefresh()
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.challenge.wrongCode')))
      setVerifyCode('')
    } finally {
      setWorking(false)
    }
  }

  const resetEnrollment = () => {
    setEnrolling(false)
    setStep(1)
    setVerifyCode('')
    setQrDataUrl('')
    setSecret('')
    setFactorId(null)
    setFriendlyName('')
    setError('')
  }

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-[4px] ${mfaEnabled ? 'bg-mint-50 text-mint-600 dark:bg-mint-500/10 dark:text-mint-400' : 'bg-primary-50 text-primary-600 dark:bg-primary-900/40 dark:text-mint-400'}`}>
            {mfaEnabled ? <SecurityShield className="h-6 w-6" /> : <ShieldX className="h-6 w-6" aria-hidden="true" />}
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.twoFactor.title')}</h3>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.twoFactor.subtitle')}</p>
          </div>
        </div>
        <span className={`wdg-chip ${mfaEnabled ? 'wdg-chip--mint' : 'wdg-chip--slate'}`}>
          {mfaEnabled ? t('security.twoFactor.enabled') : t('security.twoFactor.disabled')}
        </span>
      </div>

      {/* Liste des facteurs configurés */}
      {factors.length > 0 && (
        <div className="mt-4">
          <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">{t('security.twoFactor.configuredApps')}</p>
          <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-white/5 dark:border-white/10">
            {factors.map((factor) => (
              <li key={factor.id} className="flex items-center gap-3 px-3 py-2.5">
                <AppWindow className="h-4 w-4 shrink-0 text-primary-500 dark:text-mint-400" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">{factor.friendlyName}</p>
                  <p className="text-[11px] text-slate-400">
                    {t('security.twoFactor.addedOn', { date: formatDate(factor.createdAt, locale, false) })}
                    {factor.lastUsedAt ? ` · ${t('security.twoFactor.lastUsed', { date: formatDate(factor.lastUsedAt, locale, false) })}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRemoveFactor({ id: factor.id, friendlyName: factor.friendlyName })}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-500 transition hover:border-urgence-200 hover:text-urgence-600 dark:border-slate-700 dark:hover:border-urgence-500/30"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('security.twoFactor.removeFactor')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Enrôlement */}
      {!enrolling && (
        <div className="mt-4">
          <label htmlFor="friendly-name" className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('security.twoFactor.friendlyNameLabel')}</label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input
              id="friendly-name"
              type="text"
              value={friendlyName}
              maxLength={80}
              onChange={(event) => setFriendlyName(event.target.value)}
              placeholder={t('security.twoFactor.friendlyNamePlaceholder')}
              className="min-h-11 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={startEnroll}
              disabled={working}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-500 px-4 text-sm font-semibold text-white transition hover:bg-primary-600 disabled:opacity-60"
            >
              {working ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              {t('security.twoFactor.enable')}
            </button>
          </div>
          {error && <p role="alert" className="mt-2 text-xs font-medium text-urgence-600 dark:text-urgence-400">{error}</p>}
        </div>
      )}

      {enrolling && step === 1 && (
        <div className="mt-5 rounded-xl border border-primary-100 bg-primary-50/50 p-4 dark:border-primary-800 dark:bg-primary-900/20">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{t('security.twoFactor.scanInstructions')}</p>
          <div className="mt-3 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            {qrDataUrl && (
              <img src={qrDataUrl} alt={t('security.twoFactor.qrAlt')} width={160} height={160} className="rounded-lg border border-slate-200 bg-white p-2" />
            )}
            <div className="min-w-0 space-y-2">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{t('security.twoFactor.manualKey')}</p>
              <code className="block break-all rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] tracking-wider text-primary-700 dark:border-slate-700 dark:bg-slate-900 dark:text-mint-300">{secret}</code>
              <button
                type="button"
                onClick={copySecret}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-mint-600" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                {copied ? t('security.twoFactor.copiedKey') : t('security.twoFactor.copyKey')}
              </button>
            </div>
          </div>
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={resetEnrollment} className="min-h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">
              {t('security.twoFactor.back')}
            </button>
            <button type="button" onClick={() => setStep(2)} className="flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary-500 px-4 text-xs font-semibold text-white transition hover:bg-primary-600">
              {t('security.twoFactor.continue')}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {enrolling && step === 2 && (
        <form onSubmit={confirmEnrollment} className="mt-5 rounded-xl border border-primary-100 bg-primary-50/50 p-4 dark:border-primary-800 dark:bg-primary-900/20">
          <label htmlFor="verify-code" className="text-xs font-semibold text-slate-700 dark:text-slate-200">{t('security.twoFactor.verifyDesc')}</label>
          <input
            id="verify-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={verifyCode}
            onChange={(event) => setVerifyCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            className="mt-2 min-h-13 w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.35em] text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          {error && <p role="alert" className="mt-2 text-xs font-medium text-urgence-600 dark:text-urgence-400">{error}</p>}
          <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setStep(1)} disabled={working} className="min-h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300">
              {t('security.twoFactor.back')}
            </button>
            <button type="submit" disabled={working || verifyCode.length !== 6} className="flex min-h-10 items-center justify-center gap-2 rounded-lg bg-primary-500 px-4 text-xs font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60">
              {working ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <SecurityShield className="h-4 w-4" />}
              {t('security.twoFactor.verify')}
            </button>
          </div>
        </form>
      )}

      {enrolling && step === 3 && (
        <div className="mt-5 rounded-xl border border-mint-200 bg-mint-50 p-5 text-center dark:border-mint-500/25 dark:bg-mint-500/10">
          <Check className="mx-auto h-10 w-10 rounded-full bg-mint-500 p-2 text-white" aria-hidden="true" />
          <h4 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.twoFactor.successTitle')}</h4>
          <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-600 dark:text-slate-300">{t('security.twoFactor.successDesc')}</p>
          <button type="button" onClick={resetEnrollment} className="mt-4 min-h-11 rounded-lg bg-primary-500 px-5 text-sm font-semibold text-white transition hover:bg-primary-600">
            {t('security.twoFactor.done')}
          </button>
        </div>
      )}

      {removeFactor && (
        <ProofModal
          request={{
            title: t('security.twoFactor.disableTitle'),
            description: t('security.twoFactor.disableDesc'),
            requirePassword: true,
            mfaRequired: true,
            emailProofAvailable: overview.settings.emailProofEnabled,
          }}
          onCancel={() => setRemoveFactor(null)}
          onConfirm={async (proof) => {
            await deleteTotpFactor(removeFactor.id, proof)
            toast.success(t('security.twoFactor.disabledToast'))
            setRemoveFactor(null)
            await onRefresh()
          }}
        />
      )}
    </GlassCard>
  )
}

/* ── Carte passkeys ───────────────────────────────────────────────────── */

function PasskeysCard({ overview, onRefresh }: { overview: SecurityOverview; onRefresh: () => Promise<void> }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const locale = (i18n.language?.split('-')[0] === 'en' ? 'en' : 'fr') as Locale

  const [passkeys, setPasskeys] = useState<PasskeyInfo[] | null>(null)
  const [keyName, setKeyName] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [removeTarget, setRemoveTarget] = useState<PasskeyInfo | null>(null)

  const supported = useWebAuthnSupported()

  const load = useCallback(async () => {
    try {
      setPasskeys(await fetchPasskeys())
    } catch {
      setPasskeys([])
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load, overview.mfa.passkeys])

  const addPasskey = async () => {
    if (!supported || working) return
    setWorking(true)
    setError('')
    try {
      const { options, challengeTicket } = await passkeyRegistrationOptions()
      const response = await registerPasskey(options as Parameters<typeof registerPasskey>[0])
      await confirmPasskeyRegistration(challengeTicket, response, keyName.trim())
      setKeyName('')
      toast.success(t('security.passkeys.added'))
      await Promise.all([load(), onRefresh()])
    } catch (caught: unknown) {
      const domError = caught as { name?: string; message?: string }
      if (domError?.name === 'NotAllowedError') {
        setError(t('security.passkeys.addFailed'))
      } else {
        setError(apiErrorMessage(caught, t('security.passkeys.addFailed')))
      }
    } finally {
      setWorking(false)
    }
  }

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-900/40 dark:text-mint-400">
            <Fingerprint className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.passkeys.title')}</h3>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.passkeys.subtitle')}</p>
          </div>
        </div>
        {overview.mfa.passkeys > 0 && <span className="wdg-chip wdg-chip--mint">{overview.mfa.passkeys}</span>}
      </div>

      {!supported && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t('security.passkeys.notSupported')}
        </p>
      )}

      <div className="mt-4">
        {passkeys === null ? (
          <div className="flex justify-center py-4"><LoaderCircle className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : passkeys.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-400 dark:border-white/10">{t('security.passkeys.none')}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-white/5 dark:border-white/10">
            {passkeys.map((passkey) => (
              <li key={passkey.id} className="flex items-center gap-3 px-3 py-2.5">
                <Laptop className="h-4 w-4 shrink-0 text-primary-500 dark:text-mint-400" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <span className="truncate">{passkey.keyName}</span>
                    {passkey.backedUp && <span className="wdg-chip wdg-chip--mint !py-0.5">{t('security.passkeys.synced')}</span>}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {t('security.passkeys.addedOn', { date: formatDate(passkey.createdAt, locale, false) })}
                    {passkey.lastUsedAt ? ` · ${t('security.passkeys.lastUsed', { date: formatDate(passkey.lastUsedAt, locale, false) })}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRemoveTarget(passkey)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-500 transition hover:border-urgence-200 hover:text-urgence-600 dark:border-slate-700"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('security.passkeys.remove')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {supported && (
        <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); addPasskey() }}>
          <label className="sr-only" htmlFor="passkey-name">{t('security.passkeys.nameLabel')}</label>
          <input
            id="passkey-name"
            type="text"
            value={keyName}
            maxLength={80}
            onChange={(event) => setKeyName(event.target.value)}
            placeholder={t('security.passkeys.namePlaceholder')}
            className="min-h-11 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={working}
            className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-primary-200 bg-primary-50 px-4 text-sm font-semibold text-primary-700 transition hover:bg-primary-100 disabled:opacity-60 dark:border-primary-800 dark:bg-primary-900/40 dark:text-primary-100"
          >
            {working ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
            {working ? t('security.passkeys.adding') : t('security.passkeys.add')}
          </button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-xs font-medium text-urgence-600 dark:text-urgence-400">{error}</p>}

      {removeTarget && (
        <ProofModal
          request={{
            title: t('security.passkeys.remove'),
            description: t('security.twoFactor.disableDesc'),
            requirePassword: true,
            mfaRequired: overview.mfa.enabled,
            emailProofAvailable: overview.settings.emailProofEnabled,
          }}
          onCancel={() => setRemoveTarget(null)}
          onConfirm={async (proof) => {
            await deletePasskey(removeTarget.id, proof)
            toast.success(t('security.passkeys.removed'))
            setRemoveTarget(null)
            await Promise.all([load(), onRefresh()])
          }}
        />
      )}
    </GlassCard>
  )
}

/* ── Carte codes de récupération ──────────────────────────────────────── */

function RecoveryCodesCard({ overview, onRefresh }: { overview: SecurityOverview; onRefresh: () => Promise<void> }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const locale = (i18n.language?.split('-')[0] === 'en' ? 'en' : 'fr') as Locale

  const [codes, setCodes] = useState<string[] | null>(null)
  const [status, setStatus] = useState<{ remaining: number; generatedAt: string | null } | null>(null)
  const [proving, setProving] = useState(false)
  const [copied, setCopied] = useState(false)

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await fetchRecoveryCodes())
    } catch {
      setStatus({ remaining: overview.mfa.recoveryCodes.remaining, generatedAt: overview.mfa.recoveryCodes.generatedAt ?? null })
    }
  }, [overview.mfa.recoveryCodes.generatedAt, overview.mfa.recoveryCodes.remaining])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadStatus()
  }, [loadStatus])

  const needsProof = Boolean(status && (status.remaining > 0 || status.generatedAt))

  const generate = async () => {
    if (needsProof) {
      setProving(true)
      return
    }
    await doGenerate({})
  }

  const doGenerate = async (proof: { password?: string; code?: string; method?: string }) => {
    try {
      const result = await generateRecoveryCodes(proof)
      setCodes(result.codes)
      toast.success(t('security.recovery.generated'))
      await Promise.all([loadStatus(), onRefresh()])
    } catch (caught: unknown) {
      throw caught
    }
  }

  const copyAll = async () => {
    if (!codes) return
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const download = () => {
    if (!codes) return
    const blob = new Blob([codes.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'medisecours-codes-de-recuperation.txt'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const remaining = status?.remaining ?? overview.mfa.recoveryCodes.remaining
  const generatedAt = status?.generatedAt ?? overview.mfa.recoveryCodes.generatedAt ?? null

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${remaining > 0 ? 'bg-mint-50 text-mint-600 dark:bg-mint-500/10 dark:text-mint-400' : 'bg-urgence-50 text-urgence-600 dark:bg-urgence-500/10 dark:text-urgence-400'}`}>
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.recovery.title')}</h3>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.recovery.subtitle')}</p>
            {generatedAt && <p className="mt-1 text-[11px] font-medium text-slate-400">{formatDate(generatedAt, locale, true)}</p>}
          </div>
        </div>
        <span className={`wdg-chip ${remaining > 0 ? 'wdg-chip--mint' : 'wdg-chip--red'}`}>{t('security.recovery.remaining', { count: remaining })}</span>
      </div>

      <button
        type="button"
        onClick={generate}
        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary-200 bg-primary-50 px-4 text-sm font-semibold text-primary-700 transition hover:bg-primary-100 dark:border-primary-800 dark:bg-primary-900/40 dark:text-primary-100"
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        {generatedAt || remaining > 0 ? t('security.recovery.regenerate') : t('security.recovery.generate')}
      </button>

      {proving && (
        <ProofModal
          request={{
            title: t('security.recovery.regenerate'),
            description: t('security.proof.desc'),
            requirePassword: true,
            mfaRequired: overview.mfa.enabled,
            emailProofAvailable: overview.settings.emailProofEnabled,
          }}
          onCancel={() => setProving(false)}
          onConfirm={async (proof) => {
            await doGenerate(proof)
            setProving(false)
          }}
        />
      )}

      {codes && (
        <Modal isOpen onClose={() => setCodes(null)} title={t('security.recovery.modalTitle')} size="md">
          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.recovery.modalDesc')}</p>
          <ol className="mt-4 grid grid-cols-2 gap-2">
            {codes.map((code, index) => (
              <li key={code} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                <span className="text-[10px] font-semibold text-slate-400">{String(index + 1).padStart(2, '0')}</span>
                <code className="font-mono text-xs font-semibold tracking-wider text-primary-800 dark:text-mint-300">{code}</code>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-primary-100 bg-primary-50 px-3 py-2 text-[11px] leading-5 text-primary-900 dark:border-primary-800 dark:bg-primary-900/30 dark:text-primary-100">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t('security.recovery.neverStored')}
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={copyAll} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
              {copied ? <Check className="h-4 w-4 text-mint-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {t('security.recovery.copyAll')}
            </button>
            <button type="button" onClick={download} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('security.recovery.download')}
            </button>
            <button type="button" onClick={() => setCodes(null)} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-500 px-4 text-xs font-semibold text-white transition hover:bg-primary-600">
              <Check className="h-4 w-4" aria-hidden="true" />
              {t('security.recovery.done')}
            </button>
          </div>
        </Modal>
      )}
    </GlassCard>
  )
}

/* ── Sessions actives ─────────────────────────────────────────────────── */

function SessionsCard() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const locale = (i18n.language?.split('-')[0] === 'en' ? 'en' : 'fr') as Locale

  const [sessions, setSessions] = useState<SecuritySession[] | null>(null)
  const [working, setWorking] = useState(false)
  const { user, token } = useAuth()

  const load = useCallback(async () => {
    try {
      setSessions(await fetchSessions())
    } catch {
      setSessions([])
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  // Suivi temps réel : une nouvelle connexion sur le compte rafraîchit la
  // liste des appareils sans attendre le rechargement de la page.
  const onDeviceConnected = useCallback((payload: { device?: string; newDevice?: boolean; city?: string | null; country?: string | null }) => {
    void load()
    if (payload.newDevice) {
      const where = [payload.city, payload.country].filter(Boolean).join(', ')
      toast.info(t('security.sessions.newConnection', { device: payload.device ?? t('security.sessions.unknownDevice'), where }))
    }
  }, [load, t, toast])
  useWebSocket(user?.id ?? '', token ?? '', { onDeviceConnected })

  const revoke = async (family: string) => {
    setWorking(true)
    try {
      await revokeSession(family)
      toast.success(t('security.sessions.closed'))
      await load()
    } catch (caught: unknown) {
      toast.error(apiErrorMessage(caught, t('security.loadError')))
    } finally {
      setWorking(false)
    }
  }

  const revokeOthers = async () => {
    setWorking(true)
    try {
      await revokeOtherSessions()
      toast.success(t('security.sessions.othersClosed'))
      await load()
    } catch (caught: unknown) {
      toast.error(apiErrorMessage(caught, t('security.loadError')))
    } finally {
      setWorking(false)
    }
  }

  const toggleTrust = async (session: SecuritySession) => {
    setWorking(true)
    try {
      await setSessionTrusted(session.family, !session.isTrusted)
      await load()
    } catch (caught: unknown) {
      toast.error(apiErrorMessage(caught, t('security.loadError')))
    } finally {
      setWorking(false)
    }
  }

  const otherCount = sessions?.filter((session) => !session.isCurrent).length ?? 0

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-900/40 dark:text-mint-400">
            <MonitorSmartphone className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.sessions.title')}</h3>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.sessions.subtitle')}</p>
          </div>
        </div>
        {otherCount > 0 && (
          <button
            type="button"
            onClick={revokeOthers}
            disabled={working}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-urgence-200 px-3 text-[11px] font-semibold text-urgence-700 transition hover:bg-urgence-50 disabled:opacity-50 dark:border-urgence-500/30 dark:text-urgence-400 dark:hover:bg-urgence-500/10"
          >
            <ShieldX className="h-3.5 w-3.5" aria-hidden="true" />
            {t('security.sessions.revokeOthers')}
          </button>
        )}
      </div>

      <div className="mt-4">
        {sessions === null ? (
          <div className="flex justify-center py-4"><LoaderCircle className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : sessions.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-400 dark:border-white/10">{t('security.sessions.empty')}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-white/5 dark:border-white/10">
            {sessions.map((session) => {
              const Icon = deviceIcon(session.deviceType)
              return (
                <li key={session.family} className="flex flex-wrap items-center gap-3 px-3 py-3">
                  <Icon className="h-5 w-5 shrink-0 text-primary-500 dark:text-mint-400" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100" title={session.userAgent ?? undefined}>
                      <span className="truncate">{session.deviceLabel || [session.browser, session.os].filter(Boolean).join(' · ')}</span>
                      {session.isCurrent && <span className="wdg-chip wdg-chip--blue !py-0.5">{t('security.sessions.current')}</span>}
                      {session.isTrusted && <span className="wdg-chip wdg-chip--mint !py-0.5">{t('security.sessions.trusted')}</span>}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {t('security.sessions.lastActive', { date: formatDate(session.lastActiveAt, locale) })}
                      {session.ipAddress ? ` · ${t('security.sessions.ip', { ip: session.ipAddress })}` : ''}
                    </p>
                    {session.locationLabel ? (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-400">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        {session.locationLabel}
                      </p>
                    ) : null}
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {t('security.sessions.firstSeen', { date: formatDate(session.createdAt, locale, false) })}
                      {session.deviceFingerprint ? ` · ${t('security.sessions.fingerprint', { value: session.deviceFingerprint.slice(0, 10) })}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleTrust(session)}
                      disabled={working}
                      title={session.isTrusted ? t('security.sessions.untrust') : t('security.sessions.trust')}
                      aria-label={session.isTrusted ? t('security.sessions.untrust') : t('security.sessions.trust')}
                      aria-pressed={session.isTrusted}
                      className={`grid h-9 w-9 place-items-center rounded-lg border transition disabled:opacity-50 ${session.isTrusted ? 'border-mint-200 bg-mint-50 text-mint-600 dark:bg-mint-500/10' : 'border-slate-200 text-slate-400 hover:text-slate-600 dark:border-slate-700'}`}
                    >
                      <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                    </button>
                    {!session.isCurrent && (
                      <button
                        type="button"
                        onClick={() => revoke(session.family)}
                        disabled={working}
                        className="inline-flex min-h-9 min-w-16 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-500 transition hover:border-urgence-200 hover:text-urgence-600 disabled:opacity-50 dark:border-slate-700"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('security.sessions.revoke')}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </GlassCard>
  )
}

/* ── Préférences de sécurité ──────────────────────────────────────────── */

const SESSION_TIMEOUTS = [60, 360, 720, 1440, 10080] as const

function SecuritySettingsCard({ settings, onUpdated }: { settings: SecuritySettings; onUpdated: (next: SecuritySettings) => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState('')

  const patch = async (key: keyof SecuritySettings, value: boolean | number) => {
    setSaving(String(key))
    setError('')
    try {
      const next = await updateSettings({ [key]: value })
      onUpdated(next)
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.settingsCard.saveError')))
    } finally {
      setSaving(null)
    }
  }

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-900/40 dark:text-mint-400">
          <LockKeyhole className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.settingsCard.title')}</h3>
          <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.settingsCard.subtitle')}</p>
        </div>
      </div>

      <div className="mt-4 divide-y divide-slate-100 dark:divide-white/5">
        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{t('security.settingsCard.loginNotifications')}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{t('security.settingsCard.loginNotificationsDesc')}</p>
          </div>
          <div className={saving === 'loginNotifications' ? 'opacity-60' : ''}>
            <Toggle
              checked={settings.loginNotifications}
              onChange={(next) => patch('loginNotifications', next)}
              label={t('security.settingsCard.loginNotifications')}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{t('security.settingsCard.newDeviceAlerts')}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{t('security.settingsCard.newDeviceAlertsDesc')}</p>
          </div>
          <div className={saving === 'newDeviceAlerts' ? 'opacity-60' : ''}>
            <Toggle
              checked={settings.newDeviceAlerts}
              onChange={(next) => patch('newDeviceAlerts', next)}
              label={t('security.settingsCard.newDeviceAlerts')}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{t('security.settingsCard.requireMfa')}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{t('security.settingsCard.requireMfaDesc')}</p>
          </div>
          <div className={saving === 'requireMfaForSensitive' ? 'opacity-60' : ''}>
            <Toggle
              checked={settings.requireMfaForSensitive}
              onChange={(next) => patch('requireMfaForSensitive', next)}
              label={t('security.settingsCard.requireMfa')}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 py-3">
          <label htmlFor="session-timeout" className="min-w-0 text-xs font-semibold text-slate-800 dark:text-slate-100">
            {t('security.settingsCard.sessionTimeout')}
          </label>
          <select
            id="session-timeout"
            value={settings.sessionTimeoutMinutes}
            disabled={saving === 'sessionTimeoutMinutes'}
            onChange={(event) => patch('sessionTimeoutMinutes', Number(event.target.value))}
            className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 outline-none focus:border-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {SESSION_TIMEOUTS.map((minutes) => (
              <option key={minutes} value={minutes}>{t(`security.settingsCard.timeout${minutes === 60 ? '1h' : minutes === 360 ? '6h' : minutes === 720 ? '12h' : minutes === 1440 ? '24h' : '7d'}`)}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200">{error}</p>}
    </GlassCard>
  )
}

/* ── Journal d'activité ───────────────────────────────────────────────── */

const ACTION_TONES: Record<string, { icon: typeof Activity; tone: string }> = {
  login: { icon: KeyRound, tone: 'text-mint-600 bg-mint-50 dark:bg-mint-500/10 dark:text-mint-400' },
  logout: { icon: KeyRound, tone: 'text-slate-500 bg-slate-100 dark:bg-slate-800 dark:text-slate-400' },
  password_changed: { icon: LockKeyhole, tone: 'text-primary-600 bg-primary-50 dark:bg-primary-900/40 dark:text-mint-400' },
  password_reset_completed: { icon: LockKeyhole, tone: 'text-primary-600 bg-primary-50 dark:bg-primary-900/40 dark:text-mint-400' },
  password_change_failed: { icon: LockKeyhole, tone: 'text-urgence-600 bg-urgence-50 dark:bg-urgence-500/10 dark:text-urgence-400' },
  email_changed: { icon: Mail, tone: 'text-primary-600 bg-primary-50 dark:bg-primary-900/40 dark:text-mint-400' },
  mfa_enrolled: { icon: ShieldCheck, tone: 'text-mint-600 bg-mint-50 dark:bg-mint-500/10 dark:text-mint-400' },
  mfa_disabled: { icon: ShieldX, tone: 'text-urgence-600 bg-urgence-50 dark:bg-urgence-500/10 dark:text-urgence-400' },
  mfa_verification_failed: { icon: ShieldX, tone: 'text-urgence-600 bg-urgence-50 dark:bg-urgence-500/10 dark:text-urgence-400' },
  passkey_registered: { icon: Fingerprint, tone: 'text-mint-600 bg-mint-50 dark:bg-mint-500/10 dark:text-mint-400' },
  passkey_removed: { icon: Fingerprint, tone: 'text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-400' },
  session_revoked: { icon: MonitorSmartphone, tone: 'text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-400' },
  sessions_revoked_others: { icon: MonitorSmartphone, tone: 'text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-400' },
  login_locked: { icon: AlertTriangle, tone: 'text-urgence-600 bg-urgence-50 dark:bg-urgence-500/10 dark:text-urgence-400' },
  login_failed: { icon: AlertTriangle, tone: 'text-urgence-600 bg-urgence-50 dark:bg-urgence-500/10 dark:text-urgence-400' },
  refresh_token_reuse_detected: { icon: AlertTriangle, tone: 'text-urgence-600 bg-urgence-50 dark:bg-urgence-500/10 dark:text-urgence-400' },
  account_data_exported: { icon: Download, tone: 'text-primary-600 bg-primary-50 dark:bg-primary-900/40 dark:text-mint-400' },
  account_deactivated: { icon: LockKeyhole, tone: 'text-amber-700 bg-amber-50 dark:bg-amber-500/10 dark:text-amber-300' },
  account_reactivated: { icon: ShieldCheck, tone: 'text-mint-700 bg-mint-50 dark:bg-mint-500/10 dark:text-mint-300' },
  account_closed: { icon: AlertTriangle, tone: 'text-urgence-600 bg-urgence-50 dark:bg-urgence-500/10 dark:text-urgence-400' },
  account_deletion_requested: { icon: AlertTriangle, tone: 'text-urgence-600 bg-urgence-50 dark:bg-urgence-500/10 dark:text-urgence-400' },
}

function auditTone(action: string) {
  if (ACTION_TONES[action]) return ACTION_TONES[action]
  if (action.startsWith('mfa_') || action.startsWith('step_up') || action.startsWith('login_')) return { icon: ShieldCheck, tone: 'text-primary-600 bg-primary-50 dark:bg-primary-900/40 dark:text-mint-400' }
  if (action.startsWith('session')) return { icon: MonitorSmartphone, tone: 'text-slate-500 bg-slate-100 dark:bg-slate-800 dark:text-slate-400' }
  return { icon: Activity, tone: 'text-slate-500 bg-slate-100 dark:bg-slate-800 dark:text-slate-400' }
}

function AuditLogCard() {
  const { t, i18n } = useTranslation()
  const locale = (i18n.language?.split('-')[0] === 'en' ? 'en' : 'fr') as Locale

  const [items, setItems] = useState<AuditEntry[] | null>(null)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)

  const load = useCallback(async (offset: number) => {
    try {
      const result = await fetchAuditLog(10, offset)
      setTotal(result.total)
      setItems((current) => (offset === 0 ? result.items : [...(current ?? []), ...result.items]))
    } catch {
      setItems((current) => current ?? [])
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(0)
  }, [load])

  const loadMore = async () => {
    if (!items) return
    setLoadingMore(true)
    await load(items.length)
    setLoadingMore(false)
  }

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          <Activity className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.audit.title')}</h3>
          <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.audit.subtitle')}</p>
        </div>
      </div>

      <div className="mt-4">
        {items === null ? (
          <div className="flex justify-center py-4"><LoaderCircle className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-400 dark:border-white/10">{t('security.audit.empty')}</p>
        ) : (
          <ol className="divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-white/5 dark:border-white/10">
            {items.map((entry) => {
              const { icon: Icon, tone } = auditTone(entry.action)
              const actionLabel = t(`security.audit.actions.${entry.action}`, { defaultValue: entry.action })
              return (
                <li key={entry.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tone}`}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-100">{actionLabel}</p>
                    <p className="truncate text-[11px] text-slate-400" title={entry.userAgent ?? undefined}>
                      {formatDate(entry.createdAt, locale)}
                      {entry.ipAddress ? ` · ${entry.ipAddress}` : ''}
                      {entry.deviceLabel ? ` · ${entry.deviceLabel}` : ''}
                    </p>
                    {entry.locationLabel ? (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-slate-400">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        {entry.locationLabel}
                      </p>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </div>

      {items && items.length < total && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore}
          className="mt-3 inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-primary-600 transition hover:text-primary-800 disabled:opacity-50 dark:text-mint-400"
        >
          {loadingMore ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
          {t('security.audit.loadMore')}
        </button>
      )}
    </GlassCard>
  )
}

/* ── Bandeau envoi d'emails verrouillé ────────────────────────────────── */

function MailLockedBanner() {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-xl border border-primary-100 bg-primary-50 px-4 py-3 dark:border-primary-800 dark:bg-primary-900/30"
    >
      <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-primary-600 dark:text-mint-400" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-xs font-semibold text-primary-900 dark:text-primary-100">{t('security.mailLocked.title')}</p>
        <p className="mt-1 text-[11px] leading-5 text-primary-900/80 dark:text-primary-100/80">{t('security.mailLocked.desc')}</p>
      </div>
    </div>
  )
}

/* ── Protection avancée (programme façon Advanced Protection de Google) ── */

function AdvancedProtectionCard({ overview, onRefresh }: { overview: SecurityOverview; onRefresh: () => Promise<void> }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [proving, setProving] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  const enabled = overview.settings.advancedProtection
  const hasFactor = overview.mfa.factors.length > 0 || overview.mfa.passkeys > 0
  const hasCodes = overview.mfa.recoveryCodes.remaining > 0
  const canEnable = hasFactor && hasCodes
  const showPrereqs = !enabled && !canEnable

  const toggle = async (proof: { password?: string; code?: string; method?: string }) => {
    const target = !enabled
    setWorking(true)
    setError('')
    try {
      await setAdvancedProtection(target, proof)
      toast.success(t(target ? 'security.advanced.enabledToast' : 'security.advanced.disabledToast'))
      setProving(false)
      await onRefresh()
    } catch (caught: unknown) {
      const message = apiErrorMessage(caught, t('security.advanced.enableError'))
      setError(message)
      throw caught
    } finally {
      setWorking(false)
    }
  }

  const benefits = [
    t('security.advanced.benefit1'),
    t('security.advanced.benefit2'),
    t('security.advanced.benefit3'),
    t('security.advanced.benefit4'),
  ]

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-[4px] ${enabled ? 'bg-mint-50 text-mint-600 dark:bg-mint-500/10 dark:text-mint-400' : 'bg-primary-50 text-primary-600 dark:bg-primary-900/40 dark:text-mint-400'}`}>
            <SecurityShield className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.advanced.title')}</h3>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.advanced.subtitle')}</p>
          </div>
        </div>
        <span className={`wdg-chip ${enabled ? 'wdg-chip--mint' : 'wdg-chip--slate'}`}>
          {enabled ? t('security.advanced.enabled') : t('security.advanced.disabled')}
        </span>
      </div>

      <ul className="mt-4 space-y-2">
        {benefits.map((benefit) => (
          <li key={benefit} className="flex items-start gap-2 text-[11px] leading-5 text-slate-600 dark:text-slate-300">
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint-600 dark:text-mint-400" strokeWidth={3} aria-hidden="true" />
            {benefit}
          </li>
        ))}
      </ul>

      {showPrereqs ? (
        <div className="mt-4 rounded-xl border border-primary-100 bg-primary-50/60 px-4 py-3 dark:border-primary-800 dark:bg-primary-900/20">
          <p className="text-[11px] font-semibold text-primary-900 dark:text-primary-100">{t('security.advanced.requiresTitle')}</p>
          <ul className="mt-2 space-y-1.5">
            <li className="flex items-start gap-2 text-[11px] leading-5 text-primary-900/90 dark:text-primary-100/90">
              {hasFactor
                ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint-600 dark:text-mint-400" strokeWidth={3} aria-hidden="true" />
                : <ShieldX className="mt-0.5 h-3.5 w-3.5 shrink-0 text-urgence-500" aria-hidden="true" />}
              {t('security.advanced.needFactor')}
            </li>
            <li className="flex items-start gap-2 text-[11px] leading-5 text-primary-900/90 dark:text-primary-100/90">
              {hasCodes
                ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint-600 dark:text-mint-400" strokeWidth={3} aria-hidden="true" />
                : <ShieldX className="mt-0.5 h-3.5 w-3.5 shrink-0 text-urgence-500" aria-hidden="true" />}
              {t('security.advanced.needCodes')}
            </li>
          </ul>
          <p className="mt-2 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
            {!hasFactor ? t('security.advanced.missingMfa') : t('security.advanced.missingCodes')}
          </p>
        </div>
      ) : null}

      {error ? <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200">{error}</p> : null}

      <button
        type="button"
        onClick={() => { setError(''); setProving(true) }}
        disabled={working || (!enabled && !canEnable)}
        className={enabled
          ? 'mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-urgence-200 px-4 text-sm font-semibold text-urgence-700 transition hover:bg-urgence-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-urgence-500/30 dark:text-urgence-400 dark:hover:bg-urgence-500/10'
          : 'mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-500 px-4 text-sm font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60'}
      >
        {working ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <SecurityShield className="h-4 w-4" />}
        {enabled ? t('security.advanced.disable') : t('security.advanced.enable')}
      </button>

      {proving && (
        <ProofModal
          request={{
            title: enabled ? t('security.advanced.disableTitle') : t('security.advanced.enableTitle'),
            description: enabled ? t('security.advanced.disableDesc') : t('security.advanced.enableDesc'),
            requirePassword: true,
            mfaRequired: overview.mfa.enabled,
            emailProofAvailable: overview.settings.emailProofEnabled,
          }}
          onCancel={() => { setProving(false); setError('') }}
          onConfirm={toggle}
        />
      )}
    </GlassCard>
  )
}

/* ── Email de récupération ──────────────────────────────────────────── */

function RecoveryEmailCard({ overview, onRefresh }: { overview: SecurityOverview; onRefresh: () => Promise<void> }) {
  const { t } = useTranslation()
  const toast = useToast()
  const settings = overview.settings
  const currentEmail = settings.recoveryEmail
  const verified = settings.recoveryEmailVerified
  const locked = settings.mailLocked

  const [changing, setChanging] = useState(false)
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [phase, setPhase] = useState<'form' | 'sent'>('form')
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const [proving, setProving] = useState<false | 'add' | 'remove'>(false)
  const [error, setError] = useState('')

  const submitEmail = async (proof: { password?: string; code?: string; method?: string }) => {
    const value = email.trim().toLowerCase()
    setSending(true)
    setError('')
    try {
      const result = await setRecoveryEmail(value, proof)
      setProving(false)
      setPhase('sent')
      setEmail('')
      if (result.sent) {
        toast.success(t('security.recoveryEmail.emailSent'))
      }
      await onRefresh()
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.recoveryEmail.resendError')))
      throw caught
    } finally {
      setSending(false)
    }
  }

  const submitRemove = async (proof: { password?: string; code?: string; method?: string }) => {
    setSending(true)
    setError('')
    try {
      await deleteRecoveryEmail(proof)
      toast.success(t('security.recoveryEmail.removedToast'))
      setProving(false)
      await onRefresh()
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.recoveryEmail.removeError')))
      throw caught
    } finally {
      setSending(false)
    }
  }

  const verify = async (event: React.FormEvent) => {
    event.preventDefault()
    if (code.length !== 6) return
    setVerifying(true)
    setError('')
    try {
      await verifyRecoveryEmailCode(code)
      toast.success(t('security.recoveryEmail.verifiedToast'))
      setPhase('form')
      setCode('')
      setChanging(false)
      await onRefresh()
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.recoveryEmail.verifyError')))
      setCode('')
    } finally {
      setVerifying(false)
    }
  }

  const resend = async () => {
    setResending(true)
    setError('')
    try {
      const result = await resendRecoveryEmailCode()
      if (result.sent) toast.success(t('security.recoveryEmail.resent'))
      else if (result.mailLocked) setError(t('security.mailLocked.desc'))
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.recoveryEmail.resendError')))
    } finally {
      setResending(false)
    }
  }

  const showForm = changing || !currentEmail

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${currentEmail ? 'bg-mint-50 text-mint-600 dark:bg-mint-500/10 dark:text-mint-400' : 'bg-primary-50 text-primary-600 dark:bg-primary-900/40 dark:text-mint-400'}`}>
            <Mail className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.recoveryEmail.title')}</h3>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.recoveryEmail.subtitle')}</p>
          </div>
        </div>
        <span className={`wdg-chip ${currentEmail ? (verified ? 'wdg-chip--mint' : 'wdg-chip--slate') : 'wdg-chip--slate'}`}>
          {currentEmail ? (verified ? t('security.recoveryEmail.verified') : t('security.recoveryEmail.pending')) : t('security.recoveryEmail.none')}
        </span>
      </div>

      {currentEmail && !showForm ? (
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">{t('security.recoveryEmail.currentLabel')}</p>
          <p className="mt-1 break-all text-sm font-semibold text-slate-900 dark:text-white">{currentEmail}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setChanging(true); setPhase('form'); setError('') }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {t('security.recoveryEmail.change')}
            </button>
            <button
              type="button"
              onClick={() => setProving('remove')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-urgence-200 px-3 text-[11px] font-semibold text-urgence-700 transition hover:bg-urgence-50 dark:border-urgence-500/30 dark:text-urgence-400 dark:hover:bg-urgence-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('security.recoveryEmail.remove')}
            </button>
          </div>
        </div>
      ) : phase === 'sent' ? (
        <form onSubmit={verify} className="mt-4">
          <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">{t('security.recoveryEmail.codeSent')}</p>
          <label htmlFor="recovery-email-code" className="mt-3 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            {t('security.recoveryEmail.enterCode')}
          </label>
          <input
            id="recovery-email-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder={t('security.recoveryEmail.codePlaceholder')}
            className="mt-1 min-h-12 w-full rounded-lg border border-slate-200 bg-slate-50 px-4 text-center font-mono text-xl font-semibold tracking-[0.4em] text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          {error ? <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200">{error}</p> : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={verifying || code.length !== 6}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-500 px-4 text-xs font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {verifying ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BadgeCheck className="h-4 w-4" aria-hidden="true" />}
              {verifying ? t('security.recoveryEmail.verifying') : t('security.recoveryEmail.verify')}
            </button>
            {!locked ? (
              <button
                type="button"
                onClick={resend}
                disabled={resending}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300"
              >
                {resending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                {t('security.recoveryEmail.resend')}
              </button>
            ) : null}
          </div>
          {locked ? (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-primary-100 bg-primary-50 px-3 py-2 text-[11px] leading-5 text-primary-900 dark:border-primary-800 dark:bg-primary-900/30 dark:text-primary-100">
              <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {t('security.mailLocked.desc')}
            </p>
          ) : null}
        </form>
      ) : (
        <div className="mt-4">
          <label htmlFor="recovery-email-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
            {t('security.recoveryEmail.currentLabel')}
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input
              id="recovery-email-input"
              type="email"
              value={email}
              maxLength={180}
              onChange={(event) => { setEmail(event.target.value); setError('') }}
              placeholder={t('security.recoveryEmail.addPlaceholder')}
              className="min-h-11 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => {
                const value = email.trim().toLowerCase()
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
                  setError(t('security.recoveryEmail.invalidEmail'))
                  return
                }
                setError('')
                setProving('add')
              }}
              disabled={sending || !email.trim()}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-500 px-4 text-sm font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              {sending ? t('security.recoveryEmail.sending') : t('security.recoveryEmail.add')}
            </button>
          </div>
          {error ? <p role="alert" className="mt-2 text-xs font-medium text-urgence-600 dark:text-urgence-400">{error}</p> : null}
          <p className="mt-2 text-[10px] leading-4 text-slate-400 dark:text-slate-500">
            {locked ? t('security.recoveryEmail.pendingDesc') : t('security.recoveryEmail.subtitle')}
          </p>
        </div>
      )}

      {proving && (
        <ProofModal
          request={{
            title: proving === 'remove'
              ? t('security.recoveryEmail.remove')
              : currentEmail ? t('security.recoveryEmail.change') : t('security.recoveryEmail.title'),
            description: t('security.proof.desc'),
            requirePassword: true,
            mfaRequired: overview.mfa.enabled,
            emailProofAvailable: overview.settings.emailProofEnabled,
          }}
          onCancel={() => { setProving(false); setError('') }}
          onConfirm={proving === 'remove' ? submitRemove : submitEmail}
        />
      )}
    </GlassCard>
  )
}

/* ── Page complète ────────────────────────────────────────────────────── */

export default function SecurityCenter({ backHref }: { backHref: string }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const roles: string[] = Array.isArray((user as { roles?: unknown } | null)?.roles)
    ? (user as { roles: string[] }).roles
    : []
  const accountHref = roles.includes('ROLE_MEDECIN')
    ? '/medecin/profil'
    : roles.includes('ROLE_PERSONNEL')
      ? '/personnel/profil'
      : roles.includes('ROLE_ETABLISSEMENT')
        ? '/espace-etablissement/profil'
        : roles.includes('ROLE_ADMIN')
          ? '/admin/profil'
          : '/profil'
  const [overview, setOverview] = useState<SecurityOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      setOverview(await fetchOverview())
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.loadError')))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  const updateSettingsLocally = (settings: SecuritySettings) => {
    setOverview((current) => (current ? { ...current, settings } : current))
  }

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center p-10">
        <LoadingSpinner label={t('security.pageTitle')} />
      </div>
    )
  }

  if (error || !overview) {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-urgence-500" aria-hidden="true" />
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{error || t('security.loadError')}</p>
        <button
          type="button"
          onClick={() => { setLoading(true); load() }}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-500 px-5 text-sm font-semibold text-white transition hover:bg-primary-600"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t('security.retry')}
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-none space-y-5 px-1.5 py-5 sm:px-2.5 lg:px-3">
      <div>
        <Link href={backHref} className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 lg:hidden">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('security.backToDashboard')}
        </Link>
        <h2 className="mt-1 font-display text-xl font-semibold text-slate-900 dark:text-white sm:text-2xl">{t('security.pageTitle')}</h2>
        <p className="mt-1 text-[15px] leading-7 text-slate-500 dark:text-slate-400">{t('security.pageSubtitle')}</p>
      </div>

      <div className="sticky top-[64px] z-20 flex gap-2 overflow-x-auto rounded-[4px] border border-slate-200 bg-white/95 px-2 py-2 backdrop-blur dark:border-white/10 dark:bg-[#0B1A33]/95">
        {[
          ['score', t('security.nav.score')],
          ['protection', t('security.nav.protection')],
          ['signin', t('security.nav.signin')],
          ['devices', t('security.nav.devices')],
          ['activity', t('security.nav.activity')],
          ['danger', t('security.danger.title')],
        ].map(([id, label]) => (
          <a key={id} href={`#security-${id}`} className="shrink-0 rounded-[3px] px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-primary-50 hover:text-[#0F2C52] dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white">
            {label}
          </a>
        ))}
      </div>

      <div id="security-score"><SecurityScore overview={overview} /></div>

      {overview.settings.mailLocked ? <MailLockedBanner /> : null}

      <div id="security-protection" className="grid gap-5 lg:grid-cols-2">
        <AdvancedProtectionCard overview={overview} onRefresh={load} />
        <RecoveryEmailCard overview={overview} onRefresh={load} />
      </div>

      <div id="security-signin" className="grid gap-5 lg:grid-cols-2">
        <TwoFactorCard overview={overview} onRefresh={load} />
        <PasskeysCard overview={overview} onRefresh={load} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <RecoveryCodesCard overview={overview} onRefresh={load} />
        <SecuritySettingsCard settings={overview.settings} onUpdated={updateSettingsLocally} />
      </div>

      <div id="security-devices" className="space-y-5">
        <TrustedDevicesCard />
        <PushNotificationsSettings />
        <SessionsCard />
      </div>

      <div id="security-activity"><AuditLogCard /></div>

      <div className="flex items-center justify-between gap-4 rounded-[4px] border border-slate-200 bg-white px-5 py-4 dark:border-white/10 dark:bg-primary-800/60">
        <div className="flex min-w-0 items-center gap-3">
          <LockKeyhole className="h-5 w-5 shrink-0 text-primary-500 dark:text-mint-400" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{t('visitor.profil.securityTitle', 'Mot de passe et email')}</p>
            <p className="text-[11px] text-slate-400">{t('visitor.profil.securityDesc', 'Gérez votre mot de passe et votre adresse de connexion.')}</p>
          </div>
        </div>
        <Link
          href={accountHref}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-[3px] border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {t('security.manageAccount')}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <div id="security-danger"><DangerZone /></div>
    </div>
  )
}
