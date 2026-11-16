'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing, CalendarPlus, CalendarDays, Check, Copy, Loader2, RefreshCw, Mail } from 'lucide-react'
import api from '../../api/axios'
import GlassCard from '../ui/GlassCard'
import { useToast } from '../ui/Toast'
import { disablePushReminders, enablePushReminders, getPushSupport, type PushSupport } from '../../lib/pushNotifications'

type AgendaFeed = {
  feedUrl: string
  webcalUrl: string
  googleCalendarSubscribeUrl: string
}

/**
 * Carte "Rappels de santé" : activation des notifications push sur cet
 * appareil et abonnement au flux MediSecours dans Google Agenda, Apple
 * Calendar ou Outlook. Partagée entre l'accueil patient et l'espace
 * Maternité.
 */
export default function PushRemindersCard() {
  const { t } = useTranslation()
  const toast = useToast()
  const [support, setSupport] = useState<PushSupport | 'loading'>('loading')
  const [busy, setBusy] = useState(false)
  const [agenda, setAgenda] = useState<AgendaFeed | null>(null)
  const [agendaBusy, setAgendaBusy] = useState(false)
  const [agendaError, setAgendaError] = useState(false)

  const loadAgenda = useCallback(async () => {
    setAgendaBusy(true)
    setAgendaError(false)
    try {
      const res = await api.post('/api/agenda/token')
      setAgenda(res.data as AgendaFeed)
    } catch {
      setAgendaError(true)
    } finally {
      setAgendaBusy(false)
    }
  }, [])

  const regenerate = async () => {
    if (!window.confirm(t('patient.rappels.regenerateConfirm'))) return
    setAgendaBusy(true)
    setAgendaError(false)
    try {
      const res = await api.post('/api/agenda/token/regenerate')
      setAgenda(res.data as AgendaFeed)
      toast.success(t('patient.rappels.regenerated'))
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
      toast.success(t('patient.rappels.copied'))
    } catch {
      toast.error(t('patient.rappels.copyError'))
    }
  }

  const togglePush = async () => {
    setBusy(true)
    try {
      if (support === 'subscribed') {
        const ok = await disablePushReminders()
        if (ok) {
          setSupport(await getPushSupport())
          toast.success(t('patient.rappels.pushDisabled'))
        } else {
          toast.error(t('patient.rappels.pushError'))
        }
      } else {
        const result = await enablePushReminders()
        if (result.ok) {
          setSupport('subscribed')
          toast.success(t('patient.rappels.pushEnabled'))
        } else if (result.reason === 'denied') {
          setSupport('denied')
          toast.error(t('patient.rappels.pushDenied'))
        } else if (result.reason === 'unsupported') {
          setSupport('unsupported')
          toast.error(t('patient.rappels.pushUnsupported'))
        } else if (result.reason === 'unconfigured') {
          toast.error(t('patient.rappels.pushUnconfigured'))
        } else {
          toast.error(t('patient.rappels.pushError'))
        }
      }
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    let mounted = true
    const timer = window.setTimeout(() => {
      void getPushSupport().then((value) => {
        if (mounted) setSupport(value)
      })
      void loadAgenda()
    }, 0)
    return () => {
      mounted = false
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <GlassCard className="p-5">
      <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
        <BellRing className="h-4 w-4 text-[#0E7A5F]" aria-hidden="true" />
        {t('patient.rappels.title')}
      </h3>
      <p className="mt-1 text-[11px] leading-5 text-slate-500 dark:text-slate-400">{t('patient.rappels.subtitle')}</p>

      {/* Notifications push */}
      <div className="mt-3 rounded-xl border border-[#E3DED2] p-3 dark:border-white/10">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{t('patient.rappels.pushLabel')}</p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {support === 'subscribed'
                ? t('patient.rappels.pushStateOn')
                : support === 'denied'
                  ? t('patient.rappels.pushStateDenied')
                  : support === 'unsupported'
                    ? t('patient.rappels.pushStateUnsupported')
                    : t('patient.rappels.pushStateOff')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void togglePush()}
            disabled={busy || support === 'loading' || support === 'unsupported' || support === 'denied'}
            className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#0F2C52] px-3 text-[11px] font-semibold text-white transition hover:bg-[#16395F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : support === 'subscribed' ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <BellRing className="h-3.5 w-3.5" aria-hidden="true" />}
            {support === 'subscribed' ? t('patient.rappels.pushDeactivate') : t('patient.rappels.pushActivate')}
          </button>
        </div>
        {support === 'denied' ? (
          <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">{t('patient.rappels.pushHintDenied')}</p>
        ) : null}
      </div>

      {/* Flux calendrier */}
      <div className="mt-2 rounded-xl border border-[#E3DED2] p-3 dark:border-white/10">
        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{t('patient.rappels.calendarLabel')}</p>
        <p className="mt-0.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">{t('patient.rappels.calendarHint')}</p>
        {agendaError ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-[11px] text-red-600 dark:text-red-300">{t('patient.rappels.loadError')}</p>
            <button type="button" onClick={() => void loadAgenda()} className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-red-200 px-2 text-[11px] font-semibold text-red-600 hover:bg-red-50">
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              {t('patient.rappels.retry')}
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
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#E3DED2] bg-white px-2.5 text-[11px] font-semibold text-[#1E3A5F] transition hover:bg-[#F1F4F7]"
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              Apple
            </a>
            <a
              href={agenda.feedUrl}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#E3DED2] bg-white px-2.5 text-[11px] font-semibold text-[#1E3A5F] transition hover:bg-[#F1F4F7]"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              Outlook / ICS
            </a>
            <button
              type="button"
              onClick={() => void copy()}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#E3DED2] bg-white px-2.5 text-[11px] font-semibold text-[#51617A] transition hover:bg-[#F1F4F7]"
              title={t('patient.rappels.copyLink')}
              aria-label={t('patient.rappels.copyLink')}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {t('patient.rappels.copy')}
            </button>
            <button
              type="button"
              onClick={() => void regenerate()}
              disabled={agendaBusy}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold text-[#8A97A8] transition hover:bg-[#F1F4F7] hover:text-[#51617A] disabled:opacity-50"
              title={t('patient.rappels.regenerate')}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${agendaBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
              {t('patient.rappels.regenerate')}
            </button>
          </div>
        ) : (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {t('patient.rappels.loading')}
          </div>
        )}
      </div>
    </GlassCard>
  )
}
