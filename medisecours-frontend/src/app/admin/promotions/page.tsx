'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  Loader2,
  Mail,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
  UserCheck,
  UserRound,
  UserX,
} from 'lucide-react'
import api from '../../../api/axios'
import { fetcher } from '../../../lib/fetcher'
import EmptyState from '../../../components/ui/EmptyState'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import ConfirmModal from '../../../components/ui/ConfirmModal'
import { useToast } from '../../../components/ui/Toast'
import { useAuth } from '../../../hooks/useAuth'
import { apiErrorMessage } from '../../../lib/apiError'

type Promotion = {
  id: string
  email: string
  nom?: string | null
  prenom?: string | null
  roles?: string[]
  isSuperAdmin?: boolean
  isSelf?: boolean
  createdAt?: string | null
}

function fullName(promotion: Promotion) {
  return `${promotion.prenom ?? ''} ${promotion.nom ?? ''}`.trim()
}

export default function AdminPromotionsPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const router = useRouter()
  const { isSuperAdmin, mounted } = useAuth()

  const [email, setEmail] = useState('')
  const [promoting, setPromoting] = useState(false)
  const [revokeTarget, setRevokeTarget] = useState<Promotion | null>(null)
  const [revoking, setRevoking] = useState(false)

  const { data, error, isLoading, mutate } = useSWR<{ promotions: Promotion[] }>(
    isSuperAdmin ? '/api/admin/promotions' : null,
    fetcher,
    { revalidateOnFocus: true },
  )

  // Un administrateur simple (ou un visiteur) n'a rien à faire ici.
  if (mounted && !isSuperAdmin) {
    router.replace('/admin')
    return (
      <div className="rounded-lg border border-slate-200 bg-white px-6 py-10 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
        {t('admin.layout.fallbackSubtitle')}
      </div>
    )
  }

  const promotions = data?.promotions ?? []

  const handlePromote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const target = email.trim().toLowerCase()
    if (!target || promoting) return
    setPromoting(true)
    try {
      await api.post('/api/admin/promotions', { email: target })
      toast.success(t('admin.promotions.promoteSuccess'))
      setEmail('')
      void mutate()
    } catch (caught) {
      toast.error(apiErrorMessage(caught, t('admin.promotions.error')))
    } finally {
      setPromoting(false)
    }
  }

  const handleRevoke = async () => {
    if (!revokeTarget || revoking) return
    setRevoking(true)
    try {
      await api.post(`/api/admin/promotions/${revokeTarget.id}/revoke`)
      toast.success(t('admin.promotions.revokeSuccess'))
      setRevokeTarget(null)
      void mutate()
    } catch (caught) {
      toast.error(apiErrorMessage(caught, t('admin.promotions.error')))
    } finally {
      setRevoking(false)
    }
  }

  if (isLoading) {
    return <LoadingSpinner />
  }

  return (
    <div className="space-y-5">
      {/* Bandeau d'explication pour le super administrateur */}
      <section className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-5 py-4 dark:border-emerald-500/25 dark:bg-emerald-500/10">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          {t('admin.promotions.title')}
        </p>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-emerald-900/90 dark:text-emerald-100/90">
          {t('admin.promotions.subtitle')}
        </p>
      </section>

      {/* Formulaire de promotion */}
      <section className="rounded-lg border border-slate-200 bg-white px-5 py-5 dark:border-white/10 dark:bg-white/5">
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('admin.promotions.promoteTitle')}</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">{t('admin.promotions.promoteHint')}</p>
          </div>
        </div>
        <form onSubmit={handlePromote} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="admin-promotion-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t('admin.promotions.emailPlaceholder')}
              aria-label={t('admin.promotions.emailLabel')}
              className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:ring-4 focus:ring-emerald-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>
          <button
            type="submit"
            disabled={promoting || !email.trim()}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0B1A33] px-5 text-xs font-semibold text-white transition hover:bg-[#16395F] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {promoting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UserCheck className="h-4 w-4" aria-hidden="true" />}
            {t('admin.promotions.promoteButton')}
          </button>
        </form>
      </section>

      {/* Liste des administrateurs */}
      <section className="rounded-lg border border-slate-200 bg-white dark:border-white/10 dark:bg-white/5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/10">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <UserRound className="h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
            {t('admin.promotions.listTitle')}
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-400">
              {promotions.length}
            </span>
          </h2>
        </div>

        {error ? (
          <p className="px-5 py-6 text-center text-sm text-red-600 dark:text-red-300">{t('admin.promotions.error')}</p>
        ) : promotions.length === 0 ? (
          <EmptyState
            title={t('admin.promotions.empty')}
            icon={ShieldQuestion}
          />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {promotions.map((promotion) => {
              const name = fullName(promotion) || promotion.email
              return (
                <li key={promotion.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#0B1A33] text-white dark:bg-emerald-900">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{name}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{promotion.email}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`hidden rounded-full border px-2.5 py-1 text-[10px] font-semibold sm:inline-flex ${
                      promotion.isSuperAdmin
                        ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
                    }`}>
                      {promotion.isSuperAdmin ? t('admin.promotions.superBadge') : t('admin.promotions.adminBadge')}
                    </span>
                    {promotion.isSuperAdmin ? (
                      <span
                        className="hidden max-w-[10rem] text-[10px] leading-4 text-slate-400 sm:inline"
                        title={t('admin.promotions.superRevokeHint')}
                      >
                        {t('admin.promotions.superRevokeHint')}
                      </span>
                    ) : promotion.isSelf ? (
                      <span className="hidden max-w-[9rem] text-[10px] leading-4 text-slate-400 sm:inline" title={t('admin.promotions.selfHint')}>
                        {t('admin.promotions.selfHint')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRevokeTarget(promotion)}
                        disabled={revoking}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:text-slate-400 dark:hover:border-red-500/30 dark:hover:bg-red-500/10 dark:hover:text-red-300"
                      >
                        <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('admin.promotions.revokeButton')}
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Confirmation de révocation */}
      <ConfirmModal
        isOpen={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        onConfirm={() => void handleRevoke()}
        title={t('admin.promotions.revokeButton')}
        message={revokeTarget ? t('admin.promotions.revokeConfirm', { email: revokeTarget.email }) : ''}
        confirmText={t('admin.promotions.revokeButton')}
        type="danger"
        isLoading={revoking}
      />
    </div>
  )
}
