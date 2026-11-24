'use client'

/**
 * Invitation unique aux notifications push, affichée lors de la première
 * visite de l'application (et seulement pour les comptes connectés).
 *
 * Règles de persistance :
 *  - Une fois l'utilisateur abonné, l'invitation ne réapparaît jamais,
 *    jusqu'à ce qu'il se désabonne lui même depuis son profil (section
 *    Sécurité, carte « Notifications push sur cet appareil »).
 *  - Après un désabonnement explicite (décision « unsubscribed »), la
 *    prochaine visite re-propose l'activation.
 *  - « Plus tard » reporte l'invitation de 7 jours.
 *  - Si le navigateur a bloqué les notifications, on n'insiste pas : la
 *    carte Sécurité explique comment les réautoriser.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing, Loader2, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../ui/Toast'
import {
  enablePushReminders, getPushSupport, isPushSupported, resyncPushSubscription,
} from '../../lib/pushNotifications'

export const PUSH_GATE_DECISION_KEY = 'medisecours.pushGate.decision'
const PUSH_GATE_DISMISSED_AT_KEY = 'medisecours.pushGate.dismissedAt'
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000

function readDecision(): { decision: string | null; dismissedAt: number } {
  try {
    const decision = window.localStorage.getItem(PUSH_GATE_DECISION_KEY)
    const dismissedAt = Number(window.localStorage.getItem(PUSH_GATE_DISMISSED_AT_KEY) ?? '0')
    return { decision, dismissedAt: Number.isFinite(dismissedAt) ? dismissedAt : 0 }
  } catch {
    return { decision: null, dismissedAt: 0 }
  }
}

function writeDecision(decision: string | null) {
  try {
    if (decision === null) {
      window.localStorage.removeItem(PUSH_GATE_DECISION_KEY)
      return
    }
    window.localStorage.setItem(PUSH_GATE_DECISION_KEY, decision)
  } catch {
    /* stockage indisponible : l'invitation réapparaîtra, sans gravité */
  }
}

export default function PushPermissionGate() {
  const { t } = useTranslation()
  const toast = useToast()
  const { user, mounted } = useAuth()
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!mounted || !user) return
    if (!isPushSupported()) return
    if (typeof window === 'undefined' || !('Notification' in window)) return

    let cancelled = false
    const evaluate = async () => {
      // Déjà abonné sur cet appareil : décision « enabled » définitive
      // jusqu'au désabonnement explicite depuis le profil.
      // Une rotation des clés VAPID rend l'ancien abonnement muet : on le
      // renouvelle avant d'évaluer l'état affiché à l'utilisateur.
      await resyncPushSubscription()
      if (cancelled) return
      const support = await getPushSupport()
      if (cancelled) return
      if (support === 'subscribed') {
        writeDecision('enabled')
        return
      }
      if (support === 'denied') return

      // Une décision « enabled » sans abonnement effectif est obsolète :
      // on la retire pour que l'invitation réapparaisse.
      if (support === 'granted' && readDecision().decision === 'enabled') {
        writeDecision(null)
      }

      const { decision, dismissedAt } = readDecision()
      if (decision === 'enabled') return
      if (decision === 'dismissed' && Date.now() - dismissedAt < DISMISS_COOLDOWN_MS) return
      // « unsubscribed » : re-proposer dès la prochaine visite, comme demandé.
      setVisible(true)
    }

    void evaluate()
    return () => { cancelled = true }
  }, [mounted, user])

  const enable = async () => {
    setBusy(true)
    try {
      const result = await enablePushReminders()
      if (result.ok) {
        writeDecision('enabled')
        setVisible(false)
        toast.success(t('pushNotifications.gateEnabled'))
        return
      }
      if (result.reason === 'denied') {
        writeDecision('denied')
        setVisible(false)
        toast.error(t('pushNotifications.gateDenied'))
        return
      }
      if (result.reason === 'unsupported') {
        setVisible(false)
        toast.error(t('pushNotifications.gateUnsupported'))
        return
      }
      toast.error(t('pushNotifications.gateError'))
    } finally {
      setBusy(false)
    }
  }

  const dismiss = () => {
    writeDecision('dismissed')
    try { window.localStorage.setItem(PUSH_GATE_DISMISSED_AT_KEY, String(Date.now())) } catch { /* ignore */ }
    setVisible(false)
  }

  if (!visible) return null

  return (
    <div
      role="dialog"
      aria-label={t('pushNotifications.gateTitle')}
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-md sm:inset-x-auto sm:right-6 sm:bottom-6 sm:mx-0"
    >
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl shadow-slate-900/10 dark:border-white/10 dark:bg-primary-900">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-500/10 dark:bg-mint-500/10">
            <BellRing className="h-5 w-5 text-primary-500 dark:text-mint-400" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {t('pushNotifications.gateTitle')}
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
              {t('pushNotifications.gateBody')}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void enable()}
                disabled={busy}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-500 px-4 text-xs font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BellRing className="h-4 w-4" aria-hidden="true" />}
                {t('pushNotifications.gateEnable')}
              </button>
              <button
                type="button"
                onClick={dismiss}
                disabled={busy}
                className="inline-flex min-h-10 items-center rounded-lg px-3 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-60 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200"
              >
                {t('pushNotifications.gateLater')}
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={dismiss}
            disabled={busy}
            aria-label={t('pushNotifications.gateLater')}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/5 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
