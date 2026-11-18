'use client'

import { Suspense, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  Archive,
  AtSign,
  Clock3,
  Inbox,
  MailOpen,
  MailQuestion,
  Reply,
} from 'lucide-react'
import api from '../../../api/axios'
import { fetcher } from '../../../lib/fetcher'
import ConfirmModal from '../../../components/ui/ConfirmModal'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import { useToast } from '../../../components/ui/Toast'

type ContactStatus = 'new' | 'archived'

interface ContactMessageItem {
  id: number
  name: string
  email: string
  motif: string
  subject: string
  message: string
  locale: string
  createdAt: string
}

const MOTIF_KEYS: Record<string, string> = {
  general: 'visitor.contact.motifGeneral',
  compte: 'visitor.contact.motifAccount',
  medecin: 'visitor.contact.motifMedecin',
  personnel: 'visitor.contact.motifPersonnel',
  etablissement: 'visitor.contact.motifEstablishment',
  donnees: 'visitor.contact.motifData',
  signalement: 'visitor.contact.motifReport',
  partenariat: 'visitor.contact.motifPartenariat',
  presse: 'visitor.contact.motifPress',
  tech: 'visitor.contact.motifTech',
}

function formatDate(value: string, locale: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function DemandesContactView() {
  const toast = useToast()
  const { t, i18n } = useTranslation()
  const searchParams = useSearchParams()
  const [tab, setTab] = useState<ContactStatus>('new')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<ContactMessageItem | null>(null)
  const [archiving, setArchiving] = useState(false)

  const locale = i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'fr'
  const query = new URLSearchParams({ status: tab, page: '1', limit: '50' })
  const { data, isLoading, error, mutate } = useSWR(
    `/api/admin/contact-messages?${query.toString()}`,
    fetcher,
    { revalidateOnFocus: true },
  )
  const messages: ContactMessageItem[] = useMemo(() => (Array.isArray(data?.items) ? data.items : []), [data])

  // Le lien de la notification push ouvre directement la demande : sélection dérivée, pas d'effet.
  const autoSelected = useMemo(() => {
    const raw = searchParams.get('message')
    if (!raw) return null
    const id = Number(raw)
    if (!Number.isFinite(id)) return null
    return messages.find((m) => m.id === id) ?? null
  }, [searchParams, messages])
  const selected = messages.find((m) => m.id === selectedId) ?? autoSelected

  const archiveMessage = async () => {
    if (!archiveTarget) return
    setArchiving(true)
    try {
      await api.post(`/api/admin/contact-messages/${archiveTarget.id}/archive`)
      if (selected?.id === archiveTarget.id) setSelectedId(null)
      setArchiveTarget(null)
      await mutate()
      toast.success(t('admin.demandesContact.archived'))
    } catch {
      toast.error(t('admin.demandesContact.errorGeneric'))
    } finally {
      setArchiving(false)
    }
  }

  const motifLabel = (motif: string) => t(MOTIF_KEYS[motif] ?? MOTIF_KEYS.general)

  return (
    <div className="space-y-5">
      <ConfirmModal
        isOpen={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={archiveMessage}
        isLoading={archiving}
        title={t('admin.demandesContact.archive')}
        message={t('admin.demandesContact.archiveConfirm')}
        confirmText={t('admin.demandesContact.archive')}
      />

      {/* Onglets */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex overflow-hidden rounded-lg border border-primary-500/15 dark:border-white/10" role="tablist">
          {(['new', 'archived'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => { setTab(value); setSelectedId(null) }}
              className={`px-4 py-2 text-[13px] font-bold transition-colors ${
                tab === value
                  ? 'bg-[#0F2C52] text-white dark:bg-mint-400 dark:text-[#0F2C52]'
                  : 'text-primary-600 hover:bg-primary-500/5 dark:text-primary-100 dark:hover:bg-white/5'
              }`}
            >
              {value === 'new' ? t('admin.demandesContact.tabNew') : t('admin.demandesContact.tabArchived')}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => mutate()}
          className="inline-flex h-9 items-center gap-2 border border-primary-500/15 px-3 text-[12px] font-semibold text-primary-600 transition-colors hover:bg-primary-500/5 dark:border-white/10 dark:text-primary-100 dark:hover:bg-white/5"
        >
          <MailOpen size={15} aria-hidden="true" />
          {t('admin.demandesContact.refresh')}
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* Liste */}
        <div className="overflow-hidden rounded-lg border border-primary-500/10 bg-white dark:border-white/10 dark:bg-primary-900/40">
          {isLoading ? (
            <div className="flex items-center justify-center py-16"><LoadingSpinner /></div>
          ) : error ? (
            <div className="p-6 text-center text-[13px] text-urgence-700 dark:text-urgence-300">
              {t('admin.demandesContact.errorGeneric')}
            </div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <Inbox size={38} strokeWidth={1.4} className="text-primary-300 dark:text-primary-500" aria-hidden="true" />
              <p className="mt-3 text-[13px] font-medium text-primary-500 dark:text-primary-200">
                {tab === 'new' ? t('admin.demandesContact.emptyNew') : t('admin.demandesContact.emptyArchived')}
              </p>
            </div>
          ) : (
            <ul className="max-h-[620px] divide-y divide-primary-500/8 overflow-y-auto dark:divide-white/5">
              {messages.map((message) => {
                const active = selected?.id === message.id
                return (
                  <li key={message.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(message.id)}
                      aria-pressed={active}
                      className={`flex w-full flex-col gap-1 px-4 py-3.5 text-left transition-colors ${
                        active ? 'bg-mint-50 dark:bg-mint-500/10' : 'hover:bg-primary-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-3">
                        <span className="truncate text-[13px] font-bold text-primary-900 dark:text-white">{message.name}</span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-primary-400 dark:text-primary-300">
                          <Clock3 size={11} aria-hidden="true" />
                          {new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { day: '2-digit', month: 'short' }).format(new Date(message.createdAt))}
                        </span>
                      </span>
                      <span className="truncate text-[12px] font-medium text-primary-600 dark:text-primary-100/80">
                        {message.subject !== '' ? message.subject : motifLabel(message.motif)}
                      </span>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#8A97A8] dark:text-primary-300">
                        {motifLabel(message.motif)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* Détail */}
        <div className="rounded-lg border border-primary-500/10 bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-primary-900/40">
          {!selected ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
              <MailQuestion size={44} strokeWidth={1.3} className="text-primary-300 dark:text-primary-500" aria-hidden="true" />
              <p className="mt-4 text-[14px] font-bold text-primary-800 dark:text-white">{t('admin.demandesContact.selectTitle')}</p>
              <p className="mt-1 max-w-[38ch] text-[12px] leading-5 text-primary-500 dark:text-primary-200">{t('admin.demandesContact.selectText')}</p>
            </div>
          ) : (
            <article>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-primary-500/10 pb-4 dark:border-white/10">
                <div className="min-w-0">
                  <h2 className="text-[17px] font-bold leading-6 text-primary-900 dark:text-white">
                    {selected.subject !== '' ? selected.subject : motifLabel(selected.motif)}
                  </h2>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-primary-500 dark:text-primary-200">
                    <span className="inline-flex items-center gap-1.5">
                      <AtSign size={12} aria-hidden="true" />
                      <a href={`mailto:${selected.email}`} className="underline-offset-2 hover:underline">{selected.name} — {selected.email}</a>
                    </span>
                    <span className="tabular-nums">{t('admin.demandesContact.receivedLabel')} : {formatDate(selected.createdAt, locale)}</span>
                  </p>
                </div>
                <span className="shrink-0 border border-primary-500/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-primary-600 dark:border-white/10 dark:text-primary-100">
                  {motifLabel(selected.motif)}
                </span>
              </div>

              <p className="mt-5 whitespace-pre-wrap text-[14px] leading-7 text-primary-800 dark:text-primary-100">
                {selected.message}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-primary-500/10 pt-5 dark:border-white/10">
                <a
                  href={`mailto:${selected.email}?subject=${encodeURIComponent(`[Contact] ${selected.subject || selected.motif}`)}`}
                  className="inline-flex h-10 items-center gap-2 bg-[#0F2C52] px-4 text-[13px] font-bold text-white transition-colors hover:bg-[#0B1A33] dark:bg-mint-400 dark:text-[#0F2C52] dark:hover:bg-mint-300"
                >
                  <Reply size={15} aria-hidden="true" />
                  {t('admin.demandesContact.replyEmail')}
                </a>
                {tab === 'new' && (
                  <button
                    type="button"
                    onClick={() => setArchiveTarget(selected)}
                    className="inline-flex h-10 items-center gap-2 border border-primary-500/20 px-4 text-[13px] font-semibold text-primary-700 transition-colors hover:bg-primary-500/5 dark:border-white/15 dark:text-primary-100 dark:hover:bg-white/5"
                  >
                    <Archive size={15} aria-hidden="true" />
                    {t('admin.demandesContact.archive')}
                  </button>
                )}
              </div>
            </article>
          )}
        </div>
      </div>
    </div>
  )
}

export default function AdminDemandesContactPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-24"><LoadingSpinner /></div>}>
      <DemandesContactView />
    </Suspense>
  )
}
