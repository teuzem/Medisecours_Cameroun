'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft, Check, Fingerprint, KeyRound, LoaderCircle, LockKeyhole, Mail, ShieldCheck, Smartphone, TimerReset,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/components/ui/Toast'
import { authenticateWithPasskey } from '@/lib/webauthn'
import { useWebAuthnSupported } from '@/hooks/useWebAuthnSupported'
import {
  fetchLoginPasskeyOptions, sendMfaEmailCode, verifyLoginPasskey, verifyMfaLogin,
  type MfaChallengePayload,
} from '@/lib/security'
import { apiErrorMessage } from '@/lib/apiError'

type Method = 'totp' | 'passkey' | 'recovery' | 'email'

type VerifiedSession = { token: string; user: unknown; mfaVerified?: boolean }

export default function MfaChallenge({
  challenge,
  onVerified,
  onCancel,
  firstStep = 'password',
}: {
  challenge: MfaChallengePayload
  onVerified: (session: VerifiedSession) => void | Promise<void>
  onCancel: () => void
  firstStep?: 'password' | 'google'
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const passkeySupported = useWebAuthnSupported()

  const available = useMemo(() => {
    const items: Method[] = []
    if (challenge.mfaMethods.totp.length > 0) items.push('totp')
    if (challenge.mfaMethods.passkey && passkeySupported) items.push('passkey')
    if (challenge.mfaMethods.recovery) items.push('recovery')
    if (challenge.mfaMethods.email) items.push('email')
    return items
  }, [challenge, passkeySupported])

  const [method, setMethod] = useState<Method>(available[0] ?? 'totp')
  const [factorId, setFactorId] = useState<number>(challenge.mfaMethods.totp[0]?.id ?? 0)
  const [code, setCode] = useState('')
  const [trustDevice, setTrustDevice] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [emailCodeSent, setEmailCodeSent] = useState(false)
  const [sendingEmail, setSendingEmail] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(() => Math.max(0, challenge.mfaExpiresAt - Math.floor(Date.now() / 1000)))

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft(Math.max(0, challenge.mfaExpiresAt - Math.floor(Date.now() / 1000)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [challenge.mfaExpiresAt])

  const expired = secondsLeft <= 0

  const switchMethod = (next: Method) => {
    setMethod(next)
    setCode('')
    setError('')
  }

  const submitCode = async (event?: React.FormEvent) => {
    event?.preventDefault()
    if (loading || expired || method === 'passkey') return
    const normalized = code.trim()
    if (normalized.length < 6) return

    setLoading(true)
    setError('')
    try {
      const session = await verifyMfaLogin({
        ticket: challenge.mfaTicket,
        code: normalized,
        method: method === 'email' ? 'email' : method === 'recovery' ? 'recovery' : 'totp',
        factorId: method === 'totp' ? factorId : undefined,
        trustDevice,
      })
      await onVerified(session)
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.challenge.wrongCode')))
      setCode('')
    } finally {
      setLoading(false)
    }
  }

  const usePasskey = async () => {
    if (loading || expired) return
    setLoading(true)
    setError('')
    try {
      const { options, challengeTicket } = await fetchLoginPasskeyOptions(challenge.mfaTicket)
      const response = await authenticateWithPasskey(options as Parameters<typeof authenticateWithPasskey>[0])
      const session = await verifyLoginPasskey(challengeTicket, response)
      await onVerified(session)
    } catch (caught: unknown) {
      const domError = caught as { name?: string; message?: string }
      if (domError?.name === 'NotAllowedError' || domError?.name === 'SecurityError') {
        setError(t('security.challenge.passkeyCancelled'))
      } else {
        setError(apiErrorMessage(caught, t('security.challenge.wrongCode')))
      }
    } finally {
      setLoading(false)
    }
  }

  const requestEmailCode = async () => {
    if (sendingEmail || expired) return
    setSendingEmail(true)
    setError('')
    try {
      await sendMfaEmailCode(challenge.mfaTicket)
      setEmailCodeSent(true)
      toast.success(t('security.challenge.emailSent'))
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, t('security.challenge.emailDesc')))
    } finally {
      setSendingEmail(false)
    }
  }

  const methodTabs: { id: Method; label: string; icon: typeof Smartphone }[] = [
    ...(challenge.mfaMethods.totp.length ? [{ id: 'totp' as const, label: t('security.challenge.methodTotp'), icon: Smartphone }] : []),
    ...(challenge.mfaMethods.passkey && passkeySupported ? [{ id: 'passkey' as const, label: t('security.challenge.methodPasskey'), icon: Fingerprint }] : []),
    ...(challenge.mfaMethods.recovery ? [{ id: 'recovery' as const, label: t('security.challenge.methodRecovery'), icon: KeyRound }] : []),
    ...(challenge.mfaMethods.email ? [{ id: 'email' as const, label: t('security.challenge.methodEmail'), icon: Mail }] : []),
  ]

  const minutes = Math.floor(secondsLeft / 60)
  const seconds = secondsLeft % 60
  const expiryLabel = `${minutes}:${String(seconds).padStart(2, '0')}`

  return (
    <section aria-labelledby="mfa-challenge-title">
      {/* Progression : mot de passe validé, vérification en cours */}
      <ol className="mb-6 flex items-center gap-2 text-[11px] font-semibold" aria-label={t('security.challenge.title')}>
        <li className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <Check className="h-3 w-3" aria-hidden="true" />
          {firstStep === 'google' ? 'Google' : t('security.challenge.stepPassword')}
        </li>
        <li aria-hidden="true" className="h-px w-6 bg-slate-300 dark:bg-slate-700" />
        <li className="inline-flex items-center gap-1.5 rounded-full border border-primary-200 bg-primary-50 px-2.5 py-1 text-primary-700 dark:border-primary-700/60 dark:bg-primary-900/40 dark:text-primary-100">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          {t('security.challenge.stepVerification')}
        </li>
      </ol>

      <div className="mb-5 flex items-start gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary-500 text-white">
          <LockKeyhole className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 id="mfa-challenge-title" className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            {t('security.challenge.title')}
          </h2>
          <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
            {firstStep === 'google' ? t('security.challenge.googleAccepted') : t('security.challenge.passwordAccepted')}
          </p>
        </div>
      </div>

      {methodTabs.length > 1 && (
        <div role="tablist" aria-label={t('security.challenge.title')} className="mb-4 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-4">
          {methodTabs.map((tab) => {
            const Icon = tab.icon
            const active = method === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchMethod(tab.id)}
                className={`flex min-h-10 items-center justify-center gap-1.5 rounded-md px-2 text-[11px] font-semibold transition ${
                  active
                    ? 'bg-white text-primary-700 shadow-sm dark:bg-primary-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
              </button>
            )
          })}
        </div>
      )}

      {(method === 'totp' || method === 'recovery' || method === 'email') && (
        <form onSubmit={submitCode} className="space-y-3">
          <div>
            <label htmlFor="mfa-code" className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {method === 'totp' && t('security.challenge.totpTitle')}
              {method === 'recovery' && t('security.challenge.recoveryTitle')}
              {method === 'email' && t('security.challenge.emailTitle')}
            </label>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
              {method === 'totp' && t('security.challenge.totpDesc')}
              {method === 'recovery' && t('security.challenge.recoveryDesc')}
              {method === 'email' && (emailCodeSent ? t('security.challenge.emailSent') : t('security.challenge.emailDesc'))}
            </p>
          </div>

          {method === 'totp' && challenge.mfaMethods.totp.length > 1 && (
            <label className="block">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('security.challenge.chooseFactor')}</span>
              <select
                value={factorId}
                onChange={(event) => setFactorId(Number(event.target.value))}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {challenge.mfaMethods.totp.map((factor) => (
                  <option key={factor.id} value={factor.id}>{factor.friendlyName}</option>
                ))}
              </select>
            </label>
          )}

          {method === 'email' && !emailCodeSent ? (
            <button
              type="button"
              onClick={requestEmailCode}
              disabled={sendingEmail || expired}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-primary-200 bg-primary-50 px-5 py-3 text-sm font-semibold text-primary-700 transition hover:bg-primary-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-primary-700/60 dark:bg-primary-900/40 dark:text-primary-100"
            >
              {sendingEmail ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" aria-hidden="true" />}
              {t('security.challenge.sendEmailCode')}
            </button>
          ) : (
            <>
              <label className="sr-only" htmlFor="mfa-code">{t('security.challenge.codeLabel')}</label>
              <input
                id="mfa-code"
                type="text"
                inputMode={method === 'recovery' ? 'text' : 'numeric'}
                autoComplete="one-time-code"
                autoFocus
                autoCapitalize={method === 'recovery' ? 'characters' : 'off'}
                spellCheck={false}
                value={code}
                onChange={(event) => {
                  const raw = event.target.value
                  if (method === 'recovery') {
                    setCode(raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14))
                  } else {
                    setCode(raw.replace(/\D/g, '').slice(0, 6))
                  }
                }}
                placeholder={method === 'recovery' ? 'XXXX-XXXX-XXXX' : '000000'}
                aria-label={method === 'recovery' ? t('security.challenge.recoveryCodeLabel') : t('security.challenge.codeLabel')}
                className="min-h-14 w-full rounded-lg border border-slate-200 bg-slate-50 px-4 text-center font-mono text-2xl font-semibold tracking-[0.35em] text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-mint-400"
              />
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-white/10 dark:bg-white/5">
                <input
                  type="checkbox"
                  checked={trustDevice}
                  onChange={(event) => setTrustDevice(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#0F8A6D]"
                />
                <span className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {t('security.challenge.trustDevice')}
                </span>
              </label>
              <button
                type="submit"
                disabled={loading || expired || (method === 'recovery' ? code.replace(/-/g, '').length !== 12 : code.length !== 6)}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                {loading ? t('security.challenge.verifying') : t('security.challenge.verify')}
              </button>
            </>
          )}
        </form>
      )}

      {method === 'passkey' && (
        <div className="space-y-4 text-center">
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-full border border-mint-200 bg-mint-50 text-mint-600 dark:border-mint-500/25 dark:bg-mint-500/10 dark:text-mint-400">
            <Fingerprint className="h-9 w-9" strokeWidth={1.6} aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.challenge.passkeyTitle')}</h3>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.challenge.passkeyDesc')}</p>
          </div>
          <button
            type="button"
            onClick={usePasskey}
            disabled={loading || expired}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" aria-hidden="true" />}
            {loading ? t('security.challenge.passkeyWaiting') : t('security.challenge.passkeyButton')}
          </button>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
        <p className={`inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums ${expired || secondsLeft < 60 ? 'text-urgence-600 dark:text-urgence-400' : 'text-slate-500 dark:text-slate-400'}`} role="status">
          <TimerReset className="h-3.5 w-3.5" aria-hidden="true" />
          {expired ? t('security.challenge.expired') : t('security.challenge.expiresIn', { time: expiryLabel })}
        </p>
        {method === 'email' && emailCodeSent && !expired && (
          <button
            type="button"
            onClick={requestEmailCode}
            disabled={sendingEmail}
            className="text-[11px] font-semibold text-primary-600 underline underline-offset-2 hover:text-primary-800 disabled:opacity-50 dark:text-mint-400"
          >
            {t('security.challenge.sendEmailCode')}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={onCancel}
        disabled={loading}
        className="mt-4 inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-slate-500 transition hover:text-slate-800 disabled:opacity-50 dark:text-slate-400 dark:hover:text-slate-100"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('security.challenge.backToLogin')}
      </button>
    </section>
  )
}
