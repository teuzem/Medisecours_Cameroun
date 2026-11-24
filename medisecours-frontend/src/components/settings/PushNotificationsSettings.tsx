'use client'

/**
 * Carte « Notifications push sur cet appareil » partagée par le profil
 * Sécurité de tous les rôles (patient, personnel, médecin, établissement,
 * administration).
 *
 * L'abonnement est persistant : une fois activé, l'utilisateur reçoit
 * chaque notification MediSecours+ sur cet appareil jusqu'à ce qu'il se
 * désabonne ici. Après désabonnement, la prochaine visite reproposera
 * l'activation (le gate de première visite se réactive).
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing, CheckCircle2, Loader2, Send, ShieldAlert, Unplug } from 'lucide-react'
import {
  disablePushReminders, enablePushReminders, getPushServerStatus, getPushSupport,
  sendTestPush, type PushServerStatus, type PushSupport,
} from '../../lib/pushNotifications'
import { PUSH_GATE_DECISION_KEY } from './PushPermissionGate'
import { useToast } from '../ui/Toast'

export default function PushNotificationsSettings() {
  const { t } = useTranslation()
  const toast = useToast()
  const [support, setSupport] = useState<PushSupport | 'loading'>('loading')
  const [server, setServer] = useState<PushServerStatus | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setSupport(await getPushSupport())
    setServer(await getPushServerStatus())
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const value = await getPushSupport()
      const state = await getPushServerStatus()
      if (!cancelled) {
        setSupport(value)
        setServer(state)
      }
    })()
    return () => { cancelled = true }
  }, [])

  const enable = async () => {
    setBusy(true)
    try {
      const result = await enablePushReminders()
      if (result.ok) {
        try { window.localStorage.setItem(PUSH_GATE_DECISION_KEY, 'enabled') } catch { /* ignore */ }
        await refresh()
        toast.success(t('pushNotifications.enabled'))
        return
      }
      if (result.reason === 'denied') {
        setSupport('denied')
        toast.error(t('pushNotifications.denied'))
        return
      }
      if (result.reason === 'unsupported') {
        setSupport('unsupported')
        toast.error(t('pushNotifications.unsupported'))
        return
      }
      if (result.reason === 'unconfigured') {
        toast.error(t('pushNotifications.unconfigured'))
        return
      }
      toast.error(t('pushNotifications.error'))
    } finally {
      setBusy(false)
    }
  }

  const test = async () => {
    setBusy(true)
    try {
      const ok = await sendTestPush()
      if (ok) {
        toast.success(t('pushNotifications.testSent'))
        await refresh()
      } else {
        toast.error(t('pushNotifications.testFailed'))
        await refresh()
      }
    } finally {
      setBusy(false)
    }
  }

  const disable = async () => {
    if (typeof window !== 'undefined' && !window.confirm(t('pushNotifications.disableConfirm'))) return
    setBusy(true)
    try {
      const ok = await disablePushReminders()
      if (ok) {
        try { window.localStorage.setItem(PUSH_GATE_DECISION_KEY, 'unsubscribed') } catch { /* ignore */ }
        await refresh()
        toast.success(t('pushNotifications.disabled'))
      } else {
        toast.error(t('pushNotifications.error'))
      }
    } finally {
      setBusy(false)
    }
  }

  const subscribed = support === 'subscribed'
  const statusLabel = support === 'loading'
    ? '…'
    : support === 'subscribed'
      ? t('pushNotifications.stateSubscribed')
      : support === 'granted'
        ? t('pushNotifications.stateGranted')
        : support === 'denied'
          ? t('pushNotifications.stateDenied')
          : support === 'unsupported'
            ? t('pushNotifications.stateUnsupported')
            : support === 'default'
              ? t('pushNotifications.stateDefault')
              : t('pushNotifications.stateUnconfigured')

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-primary-800/60" aria-labelledby="push-settings-title">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-500/10 dark:bg-mint-500/10">
          <BellRing className="h-5 w-5 text-primary-500 dark:text-mint-400" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="push-settings-title" className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {t('pushNotifications.settingsTitle')}
          </h3>
          <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
            {t('pushNotifications.settingsSubtitle')}
          </p>
          <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            subscribed
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
              : support === 'denied'
                ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}>
            {subscribed ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />}
            {statusLabel}
          </p>

          {server ? (
            <div className="mt-2 space-y-0.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
              <p>{server.configured ? t('pushNotifications.serverConfigured') : t('pushNotifications.serverMissing')}</p>
              <p>{server.count > 0 ? t('pushNotifications.serverDevices', { count: server.count }) : t('pushNotifications.serverNone')}</p>
              {server.subscriptions.find((item) => item.lastSuccessAt) ? (
                <p>{t('pushNotifications.serverLastSuccess', { date: server.subscriptions.find((item) => item.lastSuccessAt)?.lastSuccessAt })}</p>
              ) : null}
            </div>
          ) : null}

          {support === 'denied' ? (
            <p className="mt-2 text-[11px] leading-5 text-slate-500 dark:text-slate-400">{t('pushNotifications.hintDenied')}</p>
          ) : null}
          {support === 'unsupported' ? (
            <p className="mt-2 text-[11px] leading-5 text-slate-500 dark:text-slate-400">{t('pushNotifications.hintUnsupported')}</p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {subscribed ? (
              <>
                <button
                  type="button"
                  onClick={() => void test()}
                  disabled={busy}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-primary-200 bg-white px-4 text-xs font-semibold text-primary-600 transition hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-primary-800 dark:bg-transparent dark:text-mint-300 dark:hover:bg-primary-900/30"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                  {t('pushNotifications.test')}
                </button>
                <button
                  type="button"
                  onClick={() => void disable()}
                  disabled={busy}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-200 bg-white px-4 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-900/50 dark:bg-transparent dark:text-red-300 dark:hover:bg-red-950/30"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Unplug className="h-4 w-4" aria-hidden="true" />}
                  {t('pushNotifications.disable')}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void enable()}
                disabled={busy || support === 'loading' || support === 'unsupported'}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-500 px-4 text-xs font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BellRing className="h-4 w-4" aria-hidden="true" />}
                {t('pushNotifications.enable')}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
