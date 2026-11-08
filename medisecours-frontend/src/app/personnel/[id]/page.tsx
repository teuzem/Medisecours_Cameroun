'use client'

import { use, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import useSWR from 'swr'
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  Copy,
  LoaderCircle,
  MapPin,
  MessageSquareText,
  Share2,
  ShieldCheck,
  Star,
  Stethoscope,
  UserRound,
  Users,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import PersonnelCard from '@/components/personnel/PersonnelCard'
import { ReviewAvatar } from '@/components/carte/ReviewMedia'
import { useAuth } from '@/hooks/useAuth'
import { usePhotoSrc } from '@/hooks/usePhotoSrc'
import type { PersonnelPublic } from '@/lib/personnel'
import { personnelFullName, personnelInitials } from '@/lib/personnel'
import { useToast } from '@/components/ui/Toast'

type AvisPersonnelPublic = {
  id: number
  note: number
  commentaire: string | null
  createdAt: string
  auteurNom: string | null
  auteurPhoto: string | null
}

type PersonnelProfil = PersonnelPublic & {
  avis?: AvisPersonnelPublic[]
  distribution?: Record<string, number>
}

type PersonnelsResponse = { items: PersonnelPublic[] }

async function fetchProfil(url: string): Promise<PersonnelProfil> {
  const res = await api.get(url)
  return res.data as PersonnelProfil
}

async function fetchCollegues(url: string): Promise<PersonnelsResponse> {
  const res = await api.get(url)
  return { items: Array.isArray(res.data?.items) ? (res.data.items as PersonnelPublic[]) : [] }
}

function Stars({ note, size = 'h-4 w-4' }: { note: number; size?: string }) {
  const { t } = useTranslation()
  return (
    <span className="flex gap-0.5" aria-label={t('personnel.profil.noteAria', { note })}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`${size} ${
            value <= Math.round(note) ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'
          }`}
          aria-hidden="true"
        />
      ))}
    </span>
  )
}

/**
 * Profil public d'un professionnel de santé.
 *
 * Une page de présentation professionnelle : couverture, identité vérifiée,
 * établissement d'exercice, note des patients et avis publiés. Le patient
 * peut noter le soignant qu'il a réellement rencontré ; la notation est
 * publique et alimente les tableaux de bord de l'établissement.
 */
export default function PersonnelPublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const { user, isAuthenticated } = useAuth()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const [note, setNote] = useState(0)
  const [commentaire, setCommentaire] = useState('')
  const [sending, setSending] = useState(false)

  const { data, isLoading, error, mutate } = useSWR<PersonnelProfil>(
    `/api/personnels-publics/${id}`,
    fetchProfil,
    { revalidateOnFocus: false },
  )

  const { data: colleguesData } = useSWR<PersonnelsResponse>(
    data?.etablissement ? `/api/personnels-publics?centre=${data.etablissement.id}&limit=7` : null,
    fetchCollegues,
    { revalidateOnFocus: false },
  )

  const { src: photo, onError: onPhotoError } = usePhotoSrc(data?.photoProfil)
  const { src: cover } = usePhotoSrc(data?.photoCouverture)
  const { src: logo } = usePhotoSrc(data?.etablissement?.logoUrl)

  const isPatient = Boolean(
    (user as any)?.type === 'patient' ||
      (user as any)?.type === 'PATIENT' ||
      (user as any)?.roles?.includes?.('ROLE_PATIENT'),
  )

  const distribution = useMemo(() => {
    const raw = data?.distribution ?? {}
    const total = Object.values(raw).reduce((sum, value) => sum + Number(value ?? 0), 0)
    return [5, 4, 3, 2, 1].map((value) => ({
      note: value,
      total: Number(raw[String(value)] ?? raw[value] ?? 0),
      pourcentage: total > 0 ? Math.round((Number(raw[String(value)] ?? raw[value] ?? 0) / total) * 100) : 0,
    }))
  }, [data?.distribution])

  const collegues = useMemo(
    () => (colleguesData?.items ?? []).filter((personnel) => personnel.id !== id).slice(0, 4),
    [colleguesData, id],
  )

  const partager = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : ''
    try {
      if (navigator.share) {
        await navigator.share({ title: data ? personnelFullName(data) : 'MediSecours', url })
      } else {
        await navigator.clipboard.writeText(url)
        toast.success(t('personnel.profil.lienCopie'))
      }
    } catch {
      // partage annulé
    }
  }

  const submitAvis = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!data) return
    if (note < 1) {
      toast.error(t('personnel.profil.noteObligatoire'))
      return
    }
    setSending(true)
    try {
      await api.post('/api/avis-personnel', {
        personnelId: data.id,
        note,
        commentaire: commentaire.trim(),
      })
      setNote(0)
      setCommentaire('')
      await mutate()
      toast.success(t('personnel.profil.avisPublie'))
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.response?.data?.error || t('personnel.profil.avisEchec'))
    } finally {
      setSending(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#F6F3EC] dark:bg-[#071225]">
        <LoaderCircle className="h-8 w-8 animate-spin text-[#1E3A5F] dark:text-emerald-400" aria-hidden="true" />
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF0F7] text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
          <UserRound className="h-7 w-7" aria-hidden="true" />
        </span>
        <p className="mt-5 font-display text-2xl font-extrabold text-[#0F2C52] dark:text-white">{t('personnel.profil.introuvable')}</p>
        <Link href="/personnels" className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#0F2C52] px-5 text-sm font-bold text-white dark:bg-emerald-600">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('personnel.annuaire.retourAnnuaire')}
        </Link>
      </div>
    )
  }

  const fullName = personnelFullName(data)
  const initiales = personnelInitials(data)
  const role = data.fonction || t(`personnel.annuaire.types.${data.typePersonnel}`)
  const avis = data.avis ?? []

  return (
    <div className="min-h-screen bg-[#F6F3EC] dark:bg-[#071225]">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/personnels"
            className="inline-flex min-h-10 items-center gap-2 text-sm font-bold text-[#466F99] transition hover:text-[#0F2C52] dark:text-white/60 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('personnel.annuaire.retourAnnuaire')}
          </Link>
          <button
            type="button"
            onClick={() => void partager()}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#DCE6F0] bg-white px-4 text-sm font-bold text-[#1E3A5F] transition hover:border-[#B9CCDD] hover:bg-[#F8FBFE] dark:border-white/10 dark:bg-white/5 dark:text-white"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            {t('personnel.profil.partager')}
          </button>
        </div>

        {/* ── Identité professionnelle ─────────────────────────────────── */}
        <section className="mt-4 overflow-hidden rounded-3xl border border-[#DCE6F0] bg-white shadow-[0_24px_70px_-45px_rgba(12,26,44,0.6)] dark:border-white/10 dark:bg-[#0B1A33]">
          <div className="relative h-44 overflow-hidden bg-gradient-to-br from-[#102237] via-[#1E3A5F] to-[#2F7D68] sm:h-56">
            {cover ? (
              <Image src={cover} alt="" fill unoptimized sizes="100vw" className="object-cover opacity-75" />
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-40"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 18% 30%, rgba(255,255,255,.55) 0, transparent 45%), radial-gradient(circle at 82% 70%, rgba(52,211,153,.45) 0, transparent 45%)',
                }}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#071225]/70 via-transparent to-transparent" aria-hidden="true" />
            <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.1em] text-[#1E3A5F] shadow-sm backdrop-blur">
                <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                {t(`personnel.annuaire.types.${data.typePersonnel}`)}
              </span>
              {data.estEnLigne ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/95 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                  {t('personnel.annuaire.enLigne')}
                </span>
              ) : null}
            </div>
          </div>

          <div className="relative px-5 pb-6 sm:px-8">
            <div className="-mt-14 flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-end gap-4">
                <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-3xl border-4 border-white bg-[#E7F7F0] text-3xl font-black text-[#14735A] shadow-xl dark:border-[#0B1A33]">
                  {photo ? (
                    <Image src={photo} alt={fullName} fill unoptimized sizes="112px" className="object-cover" onError={onPhotoError} />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center">{initiales}</span>
                  )}
                </div>
                <div className="min-w-0 pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="break-words font-display text-2xl font-extrabold tracking-[-0.02em] text-[#0F2C52] dark:text-white sm:text-3xl">
                      {fullName}
                    </h1>
                    {data.estValide ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7F0] px-2.5 py-1 text-[11px] font-bold text-[#14735A] dark:bg-emerald-500/10 dark:text-emerald-300">
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('personnel.profil.compteCertifie')}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 font-semibold text-[#14735A] dark:text-emerald-300">{role}</p>
                  {data.etablissement ? (
                    <p className="mt-1.5 flex items-center gap-1.5 text-sm text-[#6B7C93] dark:text-white/55">
                      <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {data.etablissement.nom}
                      {data.etablissement.ville ? ` · ${data.etablissement.ville}` : ''}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pb-1">
                {data.etablissement ? (
                  <Link
                    href={`/carte?centre=${data.etablissement.id}`}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#0F2C52] px-4 text-sm font-bold text-white transition hover:bg-[#1E3A5F] dark:bg-emerald-600 dark:hover:bg-emerald-500"
                  >
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.profil.voirEtablissement')}
                  </Link>
                ) : null}
              </div>
            </div>

            <div className="mt-5 grid gap-3 border-t border-[#EDF3F8] pt-5 dark:border-white/10 sm:grid-cols-3">
              <div className="rounded-2xl bg-[#F8FBFE] p-4 dark:bg-white/5">
                <p className="text-[10px] font-black uppercase tracking-[0.08em] text-[#8A9BAE] dark:text-white/40">{t('personnel.profil.noteMoyenne')}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-2xl font-extrabold tabular-nums text-[#0F2C52] dark:text-white">
                    {data.totalAvis > 0 ? data.noteMoyenne.toFixed(1) : '—'}
                  </span>
                  <Stars note={data.noteMoyenne} />
                </div>
              </div>
              <div className="rounded-2xl bg-[#F8FBFE] p-4 dark:bg-white/5">
                <p className="text-[10px] font-black uppercase tracking-[0.08em] text-[#8A9BAE] dark:text-white/40">{t('personnel.profil.avisRecusTitre')}</p>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[#0F2C52] dark:text-white">{data.totalAvis}</p>
              </div>
              <div className="rounded-2xl bg-[#F8FBFE] p-4 dark:bg-white/5">
                <p className="text-[10px] font-black uppercase tracking-[0.08em] text-[#8A9BAE] dark:text-white/40">{t('personnel.profil.numeroOrdreLabel')}</p>
                <p className="mt-1.5 truncate text-sm font-bold text-[#0F2C52] dark:text-white">{data.numeroOrdre || '—'}</p>
              </div>
            </div>
          </div>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-6">
            {/* ── À propos ─────────────────────────────────────────────── */}
            <section className="rounded-2xl border border-[#DCE6F0] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33] sm:p-6">
              <h2 className="font-display text-lg font-extrabold text-[#0F2C52] dark:text-white">{t('personnel.profil.aPropos')}</h2>
              <p className="mt-3 text-sm leading-7 text-[#466F99] dark:text-white/60">
                {t('personnel.profil.aProposTexte', {
                  prenom: data.prenom,
                  etablissement: data.etablissement?.nom ?? t('personnel.profil.etablissementIndependant'),
                  role,
                })}
              </p>
              <dl className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="flex items-start gap-2.5 rounded-xl border border-[#EDF3F8] p-3 dark:border-white/10">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#8A9BAE] dark:text-white/40">{t('personnel.profil.validation')}</dt>
                    <dd className="mt-0.5 text-sm font-bold text-[#0F2C52] dark:text-white">{t('personnel.profil.validationValue')}</dd>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-[#EDF3F8] p-3 dark:border-white/10">
                  <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A5F] dark:text-emerald-300" aria-hidden="true" />
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#8A9BAE] dark:text-white/40">{t('personnel.profil.poste')}</dt>
                    <dd className="mt-0.5 text-sm font-bold text-[#0F2C52] dark:text-white">{t(`personnel.annuaire.types.${data.typePersonnel}`)}</dd>
                  </div>
                </div>
              </dl>
            </section>

            {/* ── Avis des patients ────────────────────────────────────── */}
            <section aria-labelledby="avis-title" className="rounded-2xl border border-[#DCE6F0] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33] sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="avis-title" className="font-display text-lg font-extrabold text-[#0F2C52] dark:text-white">
                    {t('personnel.avisRecus.titre')}
                  </h2>
                  <p className="mt-1 text-sm text-[#6B7C93] dark:text-white/55">{t('personnel.avisRecus.sousTitre')}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF8E6] px-3 py-1.5 text-xs font-bold text-[#8A5A00]">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                  {data.totalAvis > 0 ? data.noteMoyenne.toFixed(1) : '—'} / 5
                </span>
              </div>

              <div className="mt-5 grid gap-5 sm:grid-cols-[190px_minmax(0,1fr)]">
                <div className="rounded-2xl bg-[#F8FBFE] p-4 dark:bg-white/5">
                  <p className="text-4xl font-extrabold tabular-nums text-[#0F2C52] dark:text-white">
                    {data.totalAvis > 0 ? data.noteMoyenne.toFixed(1) : '—'}
                  </p>
                  <div className="mt-1">
                    <Stars note={data.noteMoyenne} size="h-4 w-4" />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-[#6B7C93] dark:text-white/50">
                    {t('personnel.profil.avisCount', { count: data.totalAvis })}
                  </p>
                </div>
                <ul className="space-y-1.5">
                  {distribution.map((ligne) => (
                    <li key={ligne.note} className="flex items-center gap-2.5 text-xs">
                      <span className="w-7 shrink-0 text-right font-bold text-[#466F99] dark:text-white/60">{ligne.note}★</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#EDF3F8] dark:bg-white/10">
                        <span
                          className="block h-full rounded-full bg-amber-400"
                          style={{ width: `${ligne.pourcentage}%` }}
                        />
                      </span>
                      <span className="w-7 shrink-0 text-right tabular-nums text-[#8A9BAE] dark:text-white/40">{ligne.total}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {isPatient ? (
                <form onSubmit={submitAvis} className="mt-6 rounded-2xl border border-[#DCE6F0] bg-[#F8FBFE] p-4 dark:border-white/10 dark:bg-white/5">
                  <p className="text-sm font-bold text-[#0F2C52] dark:text-white">{t('personnel.profil.noterTitre')}</p>
                  <p className="mt-1 text-xs leading-5 text-[#6B7C93] dark:text-white/50">{t('personnel.profil.noterAide')}</p>
                  <div className="mt-3 flex items-center gap-1" role="radiogroup" aria-label={t('personnel.profil.noterTitre')}>
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={note === value}
                        aria-label={t('personnel.profil.noteAria', { note: value })}
                        onClick={() => setNote(value)}
                        className="rounded-lg p-1 transition hover:scale-110"
                      >
                        <Star
                          className={`h-7 w-7 ${
                            value <= note ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={commentaire}
                    onChange={(event) => setCommentaire(event.target.value)}
                    minLength={5}
                    maxLength={2000}
                    rows={3}
                    placeholder={t('personnel.profil.commentairePlaceholder')}
                    className="mt-3 w-full resize-y rounded-xl border border-[#DCE6F0] bg-white p-3 text-sm text-[#0F2C52] outline-none focus:border-[#1E3A5F] focus:ring-4 focus:ring-[#1E3A5F]/10 dark:border-white/10 dark:bg-[#071225] dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={sending}
                    className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#0F2C52] px-5 text-sm font-bold text-white transition hover:bg-[#1E3A5F] disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                  >
                    {sending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <MessageSquareText className="h-4 w-4" aria-hidden="true" />}
                    {sending ? t('personnel.profil.envoi') : t('personnel.profil.publier')}
                  </button>
                </form>
              ) : !isAuthenticated ? (
                <p className="mt-5 flex items-center gap-2 rounded-xl bg-[#F8FBFE] p-3 text-sm text-[#466F99] dark:bg-white/5 dark:text-white/55">
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.profil.connectezPourNoter')}
                </p>
              ) : (
                <p className="mt-5 flex items-center gap-2 rounded-xl bg-[#F8FBFE] p-3 text-sm text-[#466F99] dark:bg-white/5 dark:text-white/55">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.profil.reservePatients')}
                </p>
              )}

              <div className="mt-6 space-y-3">
                {avis.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#DCE6F0] p-6 text-center text-sm text-[#6B7C93] dark:border-white/10 dark:text-white/50">
                    {t('personnel.avisRecus.aucun')}
                  </p>
                ) : (
                  avis.map((item) => (
                    <article key={item.id} className="rounded-2xl border border-[#EDF3F8] p-4 dark:border-white/10">
                      <div className="flex items-center gap-3">
                        <ReviewAvatar nom={item.auteurNom ?? 'P'} photo={item.auteurPhoto} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#0F2C52] dark:text-white">
                            {item.auteurNom ?? t('personnel.profil.patientAnonyme')}
                          </p>
                          <Stars note={item.note} />
                        </div>
                        <time dateTime={item.createdAt} className="ml-auto shrink-0 text-xs text-[#8A9BAE] dark:text-white/40">
                          {new Date(item.createdAt).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })}
                        </time>
                      </div>
                      {item.commentaire ? (
                        <p className="mt-3 text-sm leading-6 text-[#466F99] dark:text-white/60">{item.commentaire}</p>
                      ) : null}
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* ── Colonne latérale ────────────────────────────────────────── */}
          <aside className="min-w-0 space-y-5">
            {data.etablissement ? (
              <section className="rounded-2xl border border-[#DCE6F0] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33]">
                <h2 className="font-display text-sm font-extrabold text-[#0F2C52] dark:text-white">{t('personnel.profil.etablissement')}</h2>
                <div className="mt-4 flex items-start gap-3">
                  <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#EAF0F7] text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
                    {logo ? (
                      <Image
                        src={logo}
                        alt=""
                        width={48}
                        height={48}
                        unoptimized
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#0F2C52] dark:text-white">{data.etablissement.nom}</p>
                    <p className="mt-0.5 text-xs text-[#6B7C93] dark:text-white/50">
                      {[data.etablissement.ville, data.etablissement.type?.replaceAll('_', ' ')].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
                <Link
                  href={`/carte?centre=${data.etablissement.id}`}
                  className="mt-4 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-full border border-[#DCE6F0] px-3 text-xs font-bold text-[#1E3A5F] transition hover:border-[#B9CCDD] hover:bg-[#F8FBFE] dark:border-white/10 dark:text-white"
                >
                  {t('personnel.profil.voirSurLaCarte')}
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </section>
            ) : null}

            <section className="rounded-2xl border border-[#DCE6F0] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33]">
              <h2 className="font-display text-sm font-extrabold text-[#0F2C52] dark:text-white">{t('personnel.profil.partagerProfil')}</h2>
              <p className="mt-2 text-xs leading-6 text-[#6B7C93] dark:text-white/50">{t('personnel.profil.partagerTexte')}</p>
              <button
                type="button"
                onClick={() => void partager()}
                className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-full bg-[#F1F6FA] px-3 text-xs font-bold text-[#1E3A5F] transition hover:bg-[#E6EEF6] dark:bg-white/5 dark:text-white"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.profil.copierLien')}
              </button>
            </section>

            {collegues.length > 0 ? (
              <section>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="inline-flex items-center gap-2 font-display text-sm font-extrabold text-[#0F2C52] dark:text-white">
                    <Users className="h-4 w-4 text-[#14735A]" aria-hidden="true" />
                    {t('personnel.profil.collegues')}
                  </h2>
                  {data.etablissement ? (
                    <Link href={`/personnels?centre=${data.etablissement.id}`} className="text-xs font-bold text-[#14735A] hover:underline">
                      {t('personnel.profil.voirTous')}
                    </Link>
                  ) : null}
                </div>
                <div className="space-y-3">
                  {collegues.map((collegue) => (
                    <PersonnelCard key={collegue.id} personnel={collegue} compact />
                  ))}
                </div>
              </section>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  )
}
