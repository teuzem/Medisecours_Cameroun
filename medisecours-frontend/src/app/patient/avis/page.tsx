'use client'

import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight, Building2, Loader2, MapPin, Pencil, Star, Stethoscope, Trash2 } from 'lucide-react'
import useSWR from 'swr'
import { mutate as globalMutate } from 'swr'
import api from '../../../api/axios'
import { useAuth } from '../../../hooks/useAuth'
import { usePhotoSrc } from '../../../hooks/usePhotoSrc'
import { fetcher } from '../../../lib/fetcher'
import { AVIS_ETABLISSEMENTS_KEY } from '../../../lib/keys'
import { idStrFromRelation } from '../../../types/api'
import type { Avis } from '../../../lib/carte'
import GlassCard from '../../../components/ui/GlassCard'
import SectionHeader from '../../../components/ui/SectionHeader'
import { useToast } from '../../../components/ui/Toast'

type AvisPersonnelPatient = {
  id: number
  note: number
  commentaire: string | null
  statut: string
  createdAt: string
  personnel: {
    id: string
    nom: string | null
    prenom: string | null
    photoProfil: string | null
    typePersonnel: string
    fonction: string | null
    etablissement: { id: number; nom: string; ville: string | null } | null
  } | null
}

/** Carte d'un avis laissé sur un soignant, avec sa photo réelle. */
function PersonnelReviewCard({
  review,
  locale,
  onDelete,
}: {
  review: AvisPersonnelPatient
  locale: string
  onDelete: (id: number) => void
}) {
  const { t } = useTranslation()
  const { src: photo, onError } = usePhotoSrc(review.personnel?.photoProfil)
  const personnel = review.personnel
  const fullName = `${personnel?.prenom ?? ''} ${personnel?.nom ?? ''}`.replace(/\s+/g, ' ').trim()
  const initiales = `${personnel?.prenom?.[0] ?? ''}${personnel?.nom?.[0] ?? ''}`.toUpperCase() || 'P'
  const role = personnel?.fonction || (personnel ? t(`personnel.annuaire.types.${personnel.typePersonnel}`) : '')

  return (
    <li>
      <GlassCard className="p-4">
        <div className="flex items-start gap-3">
          <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-primary-50 text-sm font-semibold text-primary-700 dark:bg-primary-500/10 dark:text-mint-200">
            {photo ? (
              <Image src={photo} alt={fullName} fill unoptimized sizes="44px" className="object-cover" onError={onError} />
            ) : (
              <span className="flex h-full w-full items-center justify-center">{initiales}</span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {personnel ? (
                  <Link
                    href={`/personnel/${personnel.id}`}
                    className="inline-flex items-center gap-1 truncate text-xs font-semibold text-slate-800 hover:text-primary-600 dark:text-slate-100 dark:hover:text-mint-300"
                  >
                    {fullName || t('patient.avisPage.personnelNotFound')}
                    <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {t('patient.avisPage.personnelNotFound')}
                  </p>
                )}
                {role ? <p className="truncate text-[11px] font-semibold text-emerald-700 dark:text-mint-300">{role}</p> : null}
                {personnel?.etablissement ? (
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-400">
                    <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {personnel.etablissement.nom}
                    {personnel.etablissement.ville ? ` · ${personnel.etablissement.ville}` : ''}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => onDelete(review.id)}
                aria-label={t('patient.avisPage.deletePersonnel')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-400 transition hover:border-red-300 hover:text-red-500 dark:border-slate-700 dark:hover:border-red-500/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-3">
              {personnel ? (
                <Link
                  href={`/personnel/${personnel.id}#avis`}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 transition hover:text-primary-900 dark:text-mint-300 dark:hover:text-mint-200"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  {t('patient.avisPage.editPersonnel')}
                </Link>
              ) : null}
            </div>

            <div className="mt-2 flex items-center gap-0.5" aria-label={`${review.note}/5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} className={`h-3.5 w-3.5 ${n <= review.note ? 'fill-amber-400 text-amber-400' : 'text-slate-200 dark:text-slate-700'}`} />
              ))}
            </div>
            {review.commentaire ? (
              <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{review.commentaire}</p>
            ) : null}
            <p className="mt-1.5 text-[11px] text-slate-400">
              {t('patient.avisPage.published', {
                date: new Date(review.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }),
              })}
            </p>
          </div>
        </div>
      </GlassCard>
    </li>
  )
}

export default function PatientAvisPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const { user, isAuthenticated } = useAuth()
  const toast = useToast()

  const { data, isLoading, error, mutate } = useSWR(
    isAuthenticated ? AVIS_ETABLISSEMENTS_KEY : null,
    fetcher,
  )

  const {
    data: personnelData,
    isLoading: personnelLoading,
    mutate: mutatePersonnel,
  } = useSWR(isAuthenticated ? '/api/patient/avis-personnel' : null, fetcher)

  const personnelReviews = useMemo<AvisPersonnelPatient[]>(() => {
    const raw = (personnelData as any)?.items ?? []
    return Array.isArray(raw) ? (raw as AvisPersonnelPatient[]) : []
  }, [personnelData])

  const myReviews = useMemo<Avis[]>(() => {
    if (!data) return []
    const raw = (data as any)?.['hydra:member'] ?? data
    if (!Array.isArray(raw)) return []
    const uid = (user as any)?.id ? String((user as any).id) : null
    if (!uid) return []
    // L'API sérialise la relation `user` d'un avis comme IRI ("/api/users/<uuid>") :
    // ni `user.id` (absent du payload) ni `userId` n'existent.
    return raw.filter((a: any) => idStrFromRelation(a?.user) === uid)
  }, [data, user])

  const removeReview = useCallback(
    async (id: number) => {
      if (!window.confirm(t('patient.avisPage.deleteConfirm'))) return
      try {
        await api.delete(`/api/avis_etablissements/${id}`)
        toast.success(t('patient.avisPage.delete'))
        await mutate()
        void globalMutate((key) => typeof key === 'string' && key.includes('/api/avis_etablissements'))
      } catch {
        toast.error(t('patient.avisPage.loadError'))
      }
    },
    [mutate, toast, t],
  )

  const removePersonnelReview = useCallback(
    async (id: number) => {
      if (!window.confirm(t('patient.avisPage.deletePersonnelConfirm'))) return
      try {
        await api.delete(`/api/avis-personnel/${id}`)
        toast.success(t('patient.avisPage.personnelDeleted'))
        await mutatePersonnel()
        void globalMutate((key) => typeof key === 'string' && key.includes('/api/personnels-publics'))
      } catch {
        toast.error(t('patient.avisPage.loadError'))
      }
    },
    [mutatePersonnel, toast, t],
  )

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      <SectionHeader
        title={t('patient.avisPage.title')}
        description={t('patient.avisPage.subtitle')}
        action={
          <Link
            href="/patient/etablissements"
            className="inline-flex min-h-8 items-center rounded-lg bg-primary-900 px-3 text-xs font-semibold text-white transition hover:bg-primary-800 dark:bg-white dark:text-primary-900"
          >
            {t('patient.avisPage.explore')}
          </Link>
        }
      />

      {isLoading ? (
        <div className="mt-8 flex items-center justify-center gap-2 py-10 text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        </div>
      ) : error ? (
        <GlassCard className="mt-4 p-8 text-center">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('patient.avisPage.loadError')}</p>
        </GlassCard>
      ) : myReviews.length === 0 ? (
        <GlassCard className="mt-4 p-8 text-center">
          <Star className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">{t('patient.avisPage.emptyTitle')}</p>
          <p className="mt-1 text-[11px] text-slate-400">{t('patient.avisPage.emptyDesc')}</p>
          <Link
            href="/patient/etablissements"
            className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-primary-900 px-3 text-xs font-semibold text-white transition hover:bg-primary-800 dark:bg-white dark:text-primary-900"
          >
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('patient.avisPage.explore')}
          </Link>
        </GlassCard>
      ) : (
        <ul className="mt-4 space-y-3">
          {myReviews.map((a: any) => (
            <li key={a.id}>
              <GlassCard className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {a.etablissement?.nom || t('patient.avisPage.notFound')}
                    </p>
                    {a.etablissement?.ville && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        {a.etablissement.ville}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeReview(a.id)}
                    aria-label={t('patient.avisPage.delete')}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-400 transition hover:border-red-300 hover:text-red-500 dark:border-slate-700 dark:hover:border-red-500/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-0.5" aria-label={`${a.note}/5`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} className={`h-3.5 w-3.5 ${n <= a.note ? 'fill-amber-400 text-amber-400' : 'text-slate-200 dark:text-slate-700'}`} />
                  ))}
                </div>
                {a.commentaire && <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{a.commentaire}</p>}
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-400">
                    {t('patient.avisPage.published', {
                      date: new Date(a.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }),
                    })}
                  </p>
                  {a.etablissement?.id ? (
                    <Link
                      href={`/etablissements/${a.etablissement.id}#avis`}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 transition hover:text-primary-900 dark:text-mint-300 dark:hover:text-mint-200"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      {t('patient.avisPage.edit')}
                    </Link>
                  ) : null}
                </div>
              </GlassCard>
            </li>
          ))}
        </ul>
      )}

      {/* Avis sur les soignants */}
      <section className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-800 dark:text-slate-100">
              {t('patient.avisPage.personnelTitle')}
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-400">{t('patient.avisPage.personnelSubtitle')}</p>
          </div>
          <Link
            href="/personnels"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:border-primary-300 hover:text-primary-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-mint-500/40 dark:hover:text-mint-300"
          >
            <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
            {t('patient.avisPage.personnelDirectory')}
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        {personnelLoading ? (
          <div className="mt-6 flex items-center justify-center gap-2 py-6 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          </div>
        ) : personnelReviews.length === 0 ? (
          <GlassCard className="mt-3 p-6 text-center">
            <Stethoscope className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">{t('patient.avisPage.personnelEmptyTitle')}</p>
            <p className="mt-1 text-[11px] text-slate-400">{t('patient.avisPage.personnelEmptyDesc')}</p>
            <Link
              href="/personnels"
              className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-primary-900 px-3 text-xs font-semibold text-white transition hover:bg-primary-800 dark:bg-white dark:text-primary-900"
            >
              {t('patient.avisPage.personnelDirectory')}
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </GlassCard>
        ) : (
          <ul className="mt-3 space-y-3">
            {personnelReviews.map((review) => (
              <PersonnelReviewCard
                key={review.id}
                review={review}
                locale={locale}
                onDelete={(id) => void removePersonnelReview(id)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
