'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Download, LoaderCircle, LockKeyhole, Power, ShieldX, Trash2 } from 'lucide-react'

import Modal from '../ui/Modal'
import { useToast } from '../ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import {
  closeAccount,
  deactivateAccount,
  exportMyData,
  reactivateAccount,
  requestAccountDeletion,
} from '@/lib/account'

type Action = 'deactivate' | 'close' | 'delete'

export default function DangerZone() {
  const { t } = useTranslation()
  const toast = useToast()
  const [action, setAction] = useState<Action | null>(null)
  const [password, setPassword] = useState('')
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)

  const word = action === 'close' ? 'FERMER' : 'SUPPRIMER'
  const needsTypedWord = action === 'close' || action === 'delete'

  const run = async () => {
    if (!action || busy) return
    if (needsTypedWord && typed !== word) return
    setBusy(true)
    try {
      if (action === 'deactivate') await deactivateAccount(password)
      if (action === 'close') await closeAccount(password)
      if (action === 'delete') await requestAccountDeletion(password)
      toast.success(t(`security.danger.${action}Done`))
      setAction(null)
      setPassword('')
      setTyped('')
    } catch (error) {
      toast.error(apiErrorMessage(error, t('security.danger.failed')))
    } finally {
      setBusy(false)
    }
  }

  const download = async () => {
    setBusy(true)
    try {
      await exportMyData()
      toast.success(t('security.danger.exportDone'))
    } catch (error) {
      toast.error(apiErrorMessage(error, t('security.danger.exportFailed')))
    } finally {
      setBusy(false)
    }
  }

  const reactivate = async () => {
    setBusy(true)
    try {
      await reactivateAccount()
      toast.success(t('security.danger.reactivateDone'))
    } catch (error) {
      toast.error(apiErrorMessage(error, t('security.danger.failed')))
    } finally {
      setBusy(false)
    }
  }

  const rows = [
    {
      key: 'export' as const,
      icon: Download,
      title: t('security.danger.exportTitle'),
      desc: t('security.danger.exportDesc'),
      button: t('security.danger.exportAction'),
      onClick: () => void download(),
      tone: 'primary',
    },
    {
      key: 'deactivate' as const,
      icon: Power,
      title: t('security.danger.deactivateTitle'),
      desc: t('security.danger.deactivateDesc'),
      button: t('security.danger.deactivateAction'),
      onClick: () => { setPassword(''); setTyped(''); setAction('deactivate') },
      tone: 'warning',
    },
    {
      key: 'close' as const,
      icon: ShieldX,
      title: t('security.danger.closeTitle'),
      desc: t('security.danger.closeDesc'),
      button: t('security.danger.closeAction'),
      onClick: () => { setPassword(''); setTyped(''); setAction('close') },
      tone: 'danger',
    },
    {
      key: 'delete' as const,
      icon: Trash2,
      title: t('security.danger.deleteTitle'),
      desc: t('security.danger.deleteDesc'),
      button: t('security.danger.deleteAction'),
      onClick: () => { setPassword(''); setTyped(''); setAction('delete') },
      tone: 'danger',
    },
  ]

  return (
    <section className="rounded-[4px] border border-urgence-500/30 bg-white p-5 sm:p-6 dark:border-urgence-500/25 dark:bg-[#0B1A33]">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[4px] bg-urgence-500/10 text-urgence-600 dark:text-urgence-400">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.danger.title')}</h3>
          <p className="mt-1 text-[13px] leading-6 text-slate-500 dark:text-slate-400">{t('security.danger.subtitle')}</p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        {rows.map((row) => {
          const Icon = row.icon
          return (
            <div key={row.key} className="flex items-start gap-3 rounded-[4px] border border-slate-200 bg-sable/40 p-4 dark:border-white/10 dark:bg-white/[0.03]">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-white/60" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-800 dark:text-white">{row.title}</p>
                <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">{row.desc}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={row.onClick}
                  className={`mt-3 inline-flex min-h-10 items-center gap-2 rounded-[3px] px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    row.tone === 'danger'
                      ? 'border border-urgence-500/40 text-urgence-600 hover:bg-urgence-500/10 dark:text-urgence-400'
                      : row.tone === 'warning'
                        ? 'border border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/10'
                        : 'border border-primary-200 text-[#0F2C52] hover:bg-primary-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5'
                  }`}
                >
                  {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                  {row.button}
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <p className="mt-4 text-[11px] leading-5 text-slate-500 dark:text-slate-400">{t('security.danger.legalNote')}</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void reactivate()}
        className="mt-3 text-xs font-semibold text-mint-700 underline underline-offset-2 disabled:opacity-60 dark:text-mint-300"
      >
        {t('security.danger.reactivateAction')}
      </button>

      <Modal
        isOpen={action !== null}
        onClose={() => setAction(null)}
        title={t('security.danger.confirmTitle')}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAction(null)} className="min-h-10 rounded-[3px] px-3 text-xs font-semibold text-slate-500 hover:bg-slate-50 dark:text-white/70 dark:hover:bg-white/5">
              {t('security.danger.cancel')}
            </button>
            <button
              type="button"
              disabled={busy || password === '' || (needsTypedWord && typed !== word)}
              onClick={() => void run()}
              className="inline-flex min-h-10 items-center gap-2 rounded-[3px] bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#173A67] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}
              {t('security.danger.confirmAction')}
            </button>
          </div>
        }
      >
        <p className="text-xs leading-6 text-slate-500 dark:text-slate-400">{t('security.danger.confirmIntro')}</p>
        <label className="mt-4 block text-xs font-semibold text-slate-700 dark:text-slate-200">
          {t('security.danger.passwordLabel')}
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-[4px] border border-slate-200 bg-white px-3 text-sm outline-none focus:border-mint-600 dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
        </label>
        {needsTypedWord ? (
          <label className="mt-3 block text-xs font-semibold text-slate-700 dark:text-slate-200">
            {t('security.danger.typeToConfirm', { word })}
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={word}
              className="mt-1.5 min-h-11 w-full rounded-[4px] border border-urgence-500/30 bg-white px-3 text-sm font-semibold tracking-wide outline-none focus:border-urgence-500 dark:bg-white/5 dark:text-white"
            />
          </label>
        ) : null}
      </Modal>
    </section>
  )
}
