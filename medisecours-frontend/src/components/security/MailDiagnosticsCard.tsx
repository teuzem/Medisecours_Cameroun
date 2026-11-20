'use client'

import { useState } from 'react'

/** Diagnostic et test d'envoi email/push, directement depuis l'espace Sécurité. */

import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, BellRing, CheckCircle2, LoaderCircle, Mail, Send } from 'lucide-react'

import api from '@/api/axios'
import GlassCard from '@/components/ui/GlassCard'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'

type Diagnostics = {
  mail: {
    enabled: boolean
    brevoConfigured: boolean
    resendConfigured: boolean
    brevoQuotaBlockedUntil: string | null
    brevoAuthBlockedUntil: string | null
    lastError: { provider: string; message: string; status: number; at: string } | null
  }
  push: { configured: boolean; subscriptions: number }
  securityHref: string
}

export default function MailDiagnosticsCard() {
  const { t } = useTranslation()
  const toast = useToast()
  const { data, mutate } = useSWR<Diagnostics>(
    '/api/security/mail-diagnostics',
    (url: string) => api.get(url).then((res) => res.data as Diagnostics),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )
  const [sending, setSending] = useState(false)

  const sendTest = async () => {
    setSending(true)
    try {
      const res = await api.post('/api/security/mail-test')
      if (res.data?.ok) toast.success(t('security.mailTest.sent'))
      else toast.error(res.data?.error || t('security.mailTest.failed'))
      await mutate()
    } catch (err) {
      toast.error(apiErrorMessage(err, t('security.mailTest.failed')))
      await mutate()
    } finally {
      setSending(false)
    }
  }

  if (!data) return null
  const { mail, push } = data
  const healthy = mail.enabled && (mail.brevoConfigured || mail.resendConfigured) && !mail.lastError

  return (
    <GlassCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-900/40 dark:text-mint-400">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.mailTest.title')}</h3>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('security.mailTest.subtitle')}</p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
          healthy
            ? 'bg-mint-50 text-mint-700 dark:bg-mint-500/10 dark:text-mint-300'
            : 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
        }`}>
          {healthy ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
          {healthy ? t('security.mailTest.healthy') : t('security.mailTest.blocked')}
        </span>
      </div>

      <div className="mt-4 grid gap-2 text-[11px] text-slate-500 dark:text-slate-400 sm:grid-cols-3">
        <p>Brevo : <strong className={mail.brevoConfigured ? 'text-mint-700' : 'text-amber-700'}>{mail.brevoConfigured ? t('security.mailTest.configured') : t('security.mailTest.missing')}</strong></p>
        <p>Resend : <strong className={mail.resendConfigured ? 'text-mint-700' : 'text-amber-700'}>{mail.resendConfigured ? t('security.mailTest.configured') : t('security.mailTest.missing')}</strong></p>
        <p className="inline-flex items-center gap-1"><BellRing className="h-3.5 w-3.5" /> {t('security.mailTest.pushDevices', { count: push.subscriptions })}</p>
      </div>

      {mail.lastError ? (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] leading-5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="font-bold">{mail.lastError.provider} · HTTP {mail.lastError.status || '—'} · {mail.lastError.at}</p>
          <p className="mt-0.5 break-words">{mail.lastError.message}</p>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void sendTest()}
          disabled={sending}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-900 px-4 text-xs font-semibold text-white transition hover:bg-primary-800 disabled:opacity-60 dark:bg-mint-600 dark:hover:bg-mint-500"
        >
          {sending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {sending ? t('security.mailTest.sending') : t('security.mailTest.send')}
        </button>
        <p className="text-[11px] text-slate-400">{t('security.mailTest.hint', { href: data.securityHref })}</p>
      </div>
    </GlassCard>
  )
}
