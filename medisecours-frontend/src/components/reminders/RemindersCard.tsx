'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BellRing, CalendarPlus, CalendarDays, Check, Copy, Loader2, RefreshCw, Mail,
  Link2, CalendarCheck2, Unplug, Info, CloudOff,
} from 'lucide-react'
import api, { refreshSession } from '../../api/axios'
import GlassCard from '../ui/GlassCard'
import { useToast } from '../ui/Toast'
import { apiErrorMessage } from '../../lib/apiError'
import {
  disablePushReminders, enablePushReminders, getPushSupport, type PushSupport,
} from '../../lib/pushNotifications'

type AgendaFeed = {
  feedUrl: string
  webcalUrl: string
  googleCalendarSubscribeUrl: string
}

type GoogleStatus = {
  configured: boolean
  connected: boolean
  googleEmail: string | null
  calendarId: string
}

/**
 * Carte « Rappels et agenda » partagée entre les tableaux de bord.
 *
 * - Notifications Web Push persistantes sur cet appareil (mobile et desktop) :
 *   la notification reste affichée jusqu'à ouverture (requireInteraction),
 *   avec vibrations et tag stable (renotify).
 * - Google Agenda : connexion OAuth utilisateur (scope calendar.events,
 *   mode hors ligne). Les rappels et rendez-vous sont ajoutés comme
 *   événements réels de l'agenda de l'utilisateur (création, mise à jour et
 *   suppression de VEVENTs), avec une alerte la veille et 2 heures avant.
 *   La synchronisation est relancée par le planificateur du serveur
 *   (app:send-rappels, toutes les REMINDERS_INTERVAL_MIN minutes).
 * - Abonnement ICS public (jeton) : alternative sans OAuth pour Google
 *   Agenda, Apple Calendar et Outlook. Le flux liste rappels et
 *   rendez-vous avec date et heure précises.
 *
 * Toute erreur reste confinée à la section concernée (message + bouton
 * réessayer) et journalisée dans la console. Jamais de crash de page.
 */
export default function RemindersCard({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  const toast = useToast()

  const [support, setSupport] = useState<PushSupport | 'loading'>('loading')
  const [busy, setBusy] = useState(false)

  const [agenda, setAgenda] = useState<AgendaFeed | null>(null)
  const [agendaBusy, setAgendaBusy] = useState(false)
  const [agendaError, setAgendaError] = useState(false)

  const [google, setGoogle] = useState<GoogleStatus | null>(null)
  const [googleLoading, setGoogleLoading] = useState(true)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [googleError, setGoogleError] = useState(false)

  const loadAgenda = useCallback(async () => {
    setAgendaBusy(true)
    setAgendaError(false)
    try {
      const res = await api.post('/api/agenda/token')
      setAgenda(res.data as AgendaFeed)
    } catch (caught) {
      const status = (caught as { response?: { status?: number } })?.response?.status
      console.error('[MediSecours] Abonnement calendrier : chargement impossible (HTTP %s)', status ?? 'réseau', (caught as { response?: { data?: unknown } })?.response?.data ?? caught)
      // Un 401 peut signifier un jeton encore en cache : on force un
      // rafraîchissement de session puis on retente une seule fois.
      if (status === 401) {
        try {
          const session = await refreshSession()
          if (session?.token) {
            const retry = await api.post('/api/agenda/token')
            setAgenda(retry.data as AgendaFeed)
            setAgendaError(false)
            return
          }
        } catch (retryError) {
          console.error('[MediSecours] Abonnement calendrier : nouvel essai après rafraîchissement impossible', retryError)
        }
      }
      setAgendaError(true)
    } finally {
      setAgendaBusy(false)
    }
  }, [])

  const loadGoogleStatus = useCallback(async (quiet = false) => {
    if (!quiet) {
      setGoogleLoading(true)
      setGoogleError(false)
    }
    try {
      const res = await api.get('/api/agenda/google/status')
      setGoogle(res.data as GoogleStatus)
      setGoogleError(false)
      return res.data as GoogleStatus
    } catch (caught) {
      const status = (caught as { response?: { status?: number } })?.response?.status
      if (!quiet) {
        console.error('[MediSecours] Google Agenda : chargement de l’état impossible (HTTP %s)', status ?? 'réseau', (caught as { response?: { data?: unknown } })?.response?.data ?? caught)
      }
      // 401 + jeton expiré : rafraîchissement puis un seul nouvel essai.
      if (status === 401) {
        try {
          const session = await refreshSession()
          if (session?.token) {
            const retry = await api.get('/api/agenda/google/status')
            setGoogle(retry.data as GoogleStatus)
            setGoogleError(false)
            return retry.data as GoogleStatus
          }
        } catch (retryError) {
          console.error('[MediSecours] Google Agenda : nouvel essai après rafraîchissement impossible', retryError)
        }
      }
      if (!quiet) setGoogleError(true)
      return null
    } finally {
      if (!quiet) setGoogleLoading(false)
    }
  }, [])

  const regenerate = async () => {
    if (typeof window !== 'undefined' && !window.confirm(t('remindersCard.icsRegenerateConfirm'))) return
    setAgendaBusy(true)
    setAgendaError(false)
    try {
      const res = await api.post('/api/agenda/token/regenerate')
      setAgenda(res.data as AgendaFeed)
      toast.success(t('remindersCard.icsRegenerated'))
    } catch {
      setAgendaError(true)
    } finally {
      setAgendaBusy(false)
    }
  }

  const copy = async () => {
    if (!agenda) return
    try {
      await navigator.clipboard.writeText(agenda.feedUrl)
      toast.success(t('remindersCard.icsLinkCopied'))
    } catch {
      toast.error(t('remindersCard.icsCopyError'))
    }
  }

  const togglePush = async () => {
    setBusy(true)
    try {
      if (support === 'subscribed') {
        const ok = await disablePushReminders()
        if (ok) {
          setSupport(await getPushSupport())
          toast.success(t('remindersCard.pushDisabled'))
        } else {
          toast.error(t('remindersCard.pushError'))
        }
      } else {
        const result = await enablePushReminders()
        if (result.ok) {
          setSupport('subscribed')
          toast.success(t('remindersCard.pushEnabled'))
        } else if (result.reason === 'denied') {
          setSupport('denied')
          toast.error(t('remindersCard.pushDenied'))
        } else if (result.reason === 'unsupported') {
          setSupport('unsupported')
          toast.error(t('remindersCard.pushUnsupported'))
        } else if (result.reason === 'unconfigured') {
          toast.error(t('remindersCard.pushUnconfigured'))
        } else {
          toast.error(t('remindersCard.pushError'))
        }
      }
    } finally {
      setBusy(false)
    }
  }

  const syncGoogle = useCallback(async () => {
    setGoogleBusy(true)
    try {
      const res = await api.post('/api/agenda/google/sync')
      const data = res.data as { created?: number; updated?: number; deleted?: number }
      toast.success(t('remindersCard.googleSyncSuccess', {
        created: data.created ?? 0,
        updated: data.updated ?? 0,
        deleted: data.deleted ?? 0,
      }))
    } catch (caught) {
      const status = (caught as { response?: { status?: number } })?.response?.status
      if (status === 412 || status === 428) {
        toast.error(t('remindersCard.googleSyncReconnect'))
        setGoogle((current) => (current ? { ...current, connected: false } : current))
      } else {
        toast.error(apiErrorMessage(caught, t('remindersCard.googleSyncError')))
      }
    } finally {
      setGoogleBusy(false)
    }
  }, [t, toast])

  const connectGoogle = async () => {
    setGoogleBusy(true)
    try {
      const returnPath = typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/'
      const res = await api.post('/api/agenda/google/connect', { returnPath })
      const url = (res.data as { url?: string })?.url
      if (url && typeof window !== 'undefined') {
        window.location.assign(url)
        return
      }
      toast.error(t('remindersCard.googleConnectError'))
      setGoogleBusy(false)
    } catch (caught) {
      toast.error(apiErrorMessage(caught, t('remindersCard.googleConnectError')))
      setGoogleBusy(false)
    }
  }

  const disconnectGoogle = async () => {
    if (typeof window !== 'undefined' && !window.confirm(t('remindersCard.googleDisconnectConfirm'))) return
    setGoogleBusy(true)
    try {
      await api.post('/api/agenda/google/disconnect')
      toast.success(t('remindersCard.googleDisconnected'))
      await loadGoogleStatus()
    } catch (caught) {
      toast.error(apiErrorMessage(caught, t('remindersCard.googleSyncError')))
    } finally {
      setGoogleBusy(false)
    }
  }

  // Montage : état push, abonnement ICS, statut Google + traitement du retour OAuth.
  useEffect(() => {
    let mounted = true
    const timer = window.setTimeout(() => {
      void getPushSupport().then((value) => {
        if (mounted) setSupport(value)
      })
      void loadAgenda()
      void loadGoogleStatus()

      // Retour du callback OAuth Google (?google_calendar=connected|error|cancelled)
      const params = new URLSearchParams(window.location.search)
      const outcome = params.get('google_calendar')
      if (outcome) {
        if (outcome === 'connected') {
          toast.success(t('remindersCard.googleConnectedToast'))
          void syncGoogle()
        } else if (outcome === 'cancelled') {
          toast.success(t('remindersCard.googleCancelledToast'))
        } else {
          toast.error(t('remindersCard.googleErrorToast'))
        }
        params.delete('google_calendar')
        const clean = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`
        window.history.replaceState(null, '', clean)
      }
    }, 0)
    return () => {
      mounted = false
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pushStateKey =
    support === 'subscribed'
      ? 'pushStateOn'
      : support === 'denied'
        ? 'pushStateDenied'
        : support === 'unsupported'
          ? 'pushStateUnsupported'
          : 'pushStateOff'

  return (
    <GlassCard className={`p-5 ${className}`}>
      <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
        <BellRing className="h-4 w-4 text-[#0E7A5F]" aria-hidden="true" />
        {t('remindersCard.title')}
      </h3>
      <p className="mt-1 text-[11px] leading-5 text-slate-500 dark:text-slate-400">{t('remindersCard.subtitle')}</p>

      {/* ── Notifications push persistantes (mobile & desktop) ─────────── */}
      <div className="mt-3 rounded-xl border border-[#E3DED2] p-3 dark:border-white/10">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{t('remindersCard.pushLabel')}</p>
            <p className="mt-0.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
              {t(`remindersCard.${pushStateKey}`)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void togglePush()}
            disabled={busy || support === 'loading' || support === 'unsupported' || support === 'denied'}
            className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#0F2C52] px-3 text-[11px] font-semibold text-white transition hover:bg-[#16395F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              : support === 'subscribed'
                ? <Check className="h-3.5 w-3.5" aria-hidden="true" />
                : <BellRing className="h-3.5 w-3.5" aria-hidden="true" />}
            {support === 'subscribed' ? t('remindersCard.pushDeactivate') : t('remindersCard.pushActivate')}
          </button>
        </div>
        {support === 'denied' ? (
          <p className="mt-2 text-[11px] leading-4 text-slate-500 dark:text-slate-400">{t('remindersCard.pushHintDenied')}</p>
        ) : null}
      </div>

      {/* ── Google Agenda (OAuth, ajout automatique) ────────────────────── */}
      <div className="mt-2 rounded-xl border border-[#E3DED2] p-3 dark:border-white/10">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <CalendarCheck2 className="h-3.5 w-3.5 text-[#0E7A5F]" aria-hidden="true" />
              {t('remindersCard.googleLabel')}
            </p>
            <p className="mt-0.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">{t('remindersCard.googleHint')}</p>
          </div>
        </div>

        {googleLoading ? (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {t('remindersCard.googleLoading')}
          </div>
        ) : googleError ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-[11px] text-red-600 dark:text-red-300">{t('remindersCard.googleLoadError')}</p>
            <button
              type="button"
              onClick={() => void loadGoogleStatus()}
              className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-red-200 px-2 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:text-red-300"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              {t('remindersCard.icsRetry')}
            </button>
          </div>
        ) : google && !google.configured ? (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] leading-4 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
            <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('remindersCard.googleNotConfigured')}
          </p>
        ) : google?.connected ? (
          <div className="mt-2">
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('remindersCard.googleConnectedAs')}{google.googleEmail ? ` : ${google.googleEmail}` : ''}</span>
            </span>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void syncGoogle()}
                disabled={googleBusy}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#0F2C52] px-2.5 text-[11px] font-semibold text-white transition hover:bg-[#16395F] disabled:opacity-50"
              >
                {googleBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                {googleBusy ? t('remindersCard.googleSyncing') : t('remindersCard.googleSync')}
              </button>
              <button
                type="button"
                onClick={() => void disconnectGoogle()}
                disabled={googleBusy}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-50 hover:text-slate-700 disabled:opacity-50 dark:border-white/15 dark:text-slate-400 dark:hover:bg-white/5"
              >
                <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
                {t('remindersCard.googleDisconnect')}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2">
            <button
              type="button"
              onClick={() => void connectGoogle()}
              disabled={googleBusy}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[#0F2C52] px-3.5 text-[11px] font-semibold text-white transition hover:bg-[#16395F] disabled:opacity-50"
            >
              {googleBusy
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                : <CalendarPlus className="h-4 w-4" aria-hidden="true" />}
              {googleBusy ? t('remindersCard.googleConnecting') : t('remindersCard.googleConnect')}
            </button>
          </div>
        )}
      </div>

      {/* ── Abonnement ICS (sans OAuth) ─────────────────────────────────── */}
      <div className="mt-2 rounded-xl border border-[#E3DED2] p-3 dark:border-white/10">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <Link2 className="h-3.5 w-3.5 text-[#1E3A5F] dark:text-emerald-300" aria-hidden="true" />
          {t('remindersCard.icsLabel')}
        </p>
        <p className="mt-0.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">{t('remindersCard.icsHint')}</p>
        {agendaError ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-[11px] text-red-600 dark:text-red-300">{t('remindersCard.icsLoadError')}</p>
            <button
              type="button"
              onClick={() => void loadAgenda()}
              className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-red-200 px-2 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:text-red-300"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              {t('remindersCard.icsRetry')}
            </button>
          </div>
        ) : agenda ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <a
              href={agenda.googleCalendarSubscribeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#0F2C52] px-2.5 text-[11px] font-semibold text-white transition hover:bg-[#16395F]"
            >
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Google
            </a>
            <a
              href={agenda.webcalUrl}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#E3DED2] bg-white px-2.5 text-[11px] font-semibold text-[#1E3A5F] transition hover:bg-[#F1F4F7] dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              Apple
            </a>
            <a
              href={agenda.feedUrl}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#E3DED2] bg-white px-2.5 text-[11px] font-semibold text-[#1E3A5F] transition hover:bg-[#F1F4F7] dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Outlook / ICS
            </a>
            <button
              type="button"
              onClick={() => void copy()}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#E3DED2] bg-white px-2.5 text-[11px] font-semibold text-[#51617A] transition hover:bg-[#F1F4F7] dark:border-white/15 dark:bg-white/5 dark:text-slate-300"
              title={t('remindersCard.icsCopy')}
              aria-label={t('remindersCard.icsCopy')}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {t('remindersCard.icsCopy')}
            </button>
            <button
              type="button"
              onClick={() => void regenerate()}
              disabled={agendaBusy}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold text-[#8A97A8] transition hover:bg-[#F1F4F7] hover:text-[#51617A] disabled:opacity-50 dark:hover:bg-white/5 dark:hover:text-slate-300"
              title={t('remindersCard.icsRegenerate')}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${agendaBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
              {t('remindersCard.icsRegenerate')}
            </button>
          </div>
        ) : (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {t('remindersCard.icsLoading')}
          </div>
        )}
        {google?.connected ? (
          <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-4 text-slate-400 dark:text-slate-500">
            <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
            {t('remindersCard.icsHint')}
          </p>
        ) : null}
      </div>
    </GlassCard>
  )
}
