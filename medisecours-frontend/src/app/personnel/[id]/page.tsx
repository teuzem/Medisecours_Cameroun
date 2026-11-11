'use client'

import { use, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowUpRight,
  AtSign,
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Globe,
  Languages,
  LoaderCircle,
  MapPin,
  MessageSquareText,
  Music2,
  Share2,
  ShieldCheck,
  Star,
  Stethoscope,
  UserCheck,
  UserPlus,
  UserRound,
  Users,
  Video,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import BrandLogo from '@/components/layout/BrandLogo'
import DashboardFooter from '@/components/layout/DashboardFooter'
import { ReviewAvatar } from '@/components/carte/ReviewMedia'
import PersonnelActivityFeed from '@/components/personnel/PersonnelActivityFeed'
import PersonnelReviewForm, { type AvisExistant } from '@/components/personnel/PersonnelReviewForm'
import styles from './profile.module.css'
import { useAuth } from '@/hooks/useAuth'
import { useLocale } from '@/hooks/useLocale'
import { usePhotoSrc } from '@/hooks/usePhotoSrc'
import type { PersonnelPublic } from '@/lib/personnel'
import { personnelFullName, personnelInitials } from '@/lib/personnel'
import { useToast } from '@/components/ui/Toast'

type AvisPersonnelPublic = {
  id: number
  note: number
  commentaire: string | null
  createdAt: string
  auteurId: string | null
  auteurNom: string | null
  auteurPhoto: string | null
}

type PersonnelProfil = PersonnelPublic & {
  avis?: AvisPersonnelPublic[]
  distribution?: Record<string, number>
  abonnes?: number
  suis?: boolean
}

type PersonnelsResponse = { items: PersonnelPublic[] }
type AvisEligibilite = { eligible: boolean; raison: string | null; avis: AvisExistant | null }

async function fetchEligibilite([url]: readonly [string, string]): Promise<AvisEligibilite> {
  const res = await api.get<AvisEligibilite>(url)
  return res.data
}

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
    <span className="inline-flex gap-0.5" aria-label={t('personnel.profil.noteAria', { note })}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`${size} ${
            value <= Math.round(note) ? 'fill-amber-400 text-amber-400' : 'text-[#D7DCE3]'
          }`}
          aria-hidden="true"
        />
      ))}
    </span>
  )
}

function ColleagueRow({ personnel }: { personnel: PersonnelPublic }) {
  const { t } = useTranslation()
  const { src: photo, onError } = usePhotoSrc(personnel.photoProfil)
  const name = personnelFullName(personnel)

  return (
    <Link
      href={`/personnel/${personnel.id}`}
      className="group flex items-center gap-3 rounded-xl p-2 transition hover:bg-[#F6F8FA]"
    >
      <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-[#E7F7F0] text-sm font-bold text-[#14735A]">
        {photo ? (
          <Image src={photo} alt={name} fill unoptimized sizes="44px" className="object-cover" onError={onError} />
        ) : (
          <span className="grid h-full w-full place-items-center">{personnelInitials(personnel)}</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          <span className="truncate text-[13px] font-semibold text-[#142B44]">{name}</span>
          {personnel.estValide ? (
            <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-[#69778A]">
          {personnel.fonction || t(`personnel.annuaire.types.${personnel.typePersonnel}`)}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-[#B2BCC9] transition group-hover:translate-x-0.5 group-hover:text-[#1E3A5F]" aria-hidden="true" />
    </Link>
  )
}

function ProfileSkeleton() {
  return (
    <div className="min-h-dvh bg-[#F3F0E8]">
      <div className="h-16 border-b border-[#E4DFD3] bg-[#FBFAF6]" />
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="h-72 animate-pulse rounded-2xl bg-white/70" />
        <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="h-96 animate-pulse rounded-2xl bg-white/70" />
          <div className="h-72 animate-pulse rounded-2xl bg-white/70" />
        </div>
      </div>
    </div>
  )
}

export default function PersonnelPublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { t, i18n } = useTranslation()
  const router = useRouter()
  const { locale, setLocale } = useLocale()
  const reducedMotion = useReducedMotion()
  const toast = useToast()
  const { user, isAuthenticated, mounted } = useAuth()
  const dateLocale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const [filtre, setFiltre] = useState<'tous' | 5 | 4 | 'low'>('tous')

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

  const avis = useMemo(() => data?.avis ?? [], [data?.avis])

  const patientId = isAuthenticated && isPatient && user?.id ? String(user.id) : null
  const {
    data: eligibilite,
    error: eligibiliteError,
    isLoading: eligibiliteLoading,
    isValidating: eligibiliteValidating,
    mutate: mutateEligibilite,
  } = useSWR<AvisEligibilite>(
    mounted && patientId ? [`/api/personnels/${id}/avis/eligibilite`, patientId] : null,
    fetchEligibilite,
    { keepPreviousData: false, shouldRetryOnError: false },
  )
  // L'avis personnel peut ne pas figurer parmi les 50 derniers avis publics.
  const monAvis = patientId ? eligibilite?.avis ?? null : null
  const reviewIdentity = `${patientId ?? 'visiteur'}:${id}`
  const [refreshErrorFor, setRefreshErrorFor] = useState<string | null>(null)
  const [refreshPending, setRefreshPending] = useState(false)

  const refreshReviews = async () => {
    setRefreshPending(true)
    const results = await Promise.allSettled([mutate(), mutateEligibilite()])
    setRefreshErrorFor(results.some((result) => result.status === 'rejected') ? reviewIdentity : null)
    setRefreshPending(false)
  }

  const saveReview = async (saved: AvisExistant) => {
    await mutateEligibilite((current) => current ? { ...current, avis: saved } : current, { revalidate: false })
    await refreshReviews()
  }

  const deleteReview = async () => {
    // L'éligibilité de création doit être revérifiée après une suppression.
    await mutateEligibilite((current) => current ? { ...current, eligible: false, avis: null } : current, { revalidate: false })
    await refreshReviews()
  }

  const distribution = useMemo(() => {
    const raw = data?.distribution ?? {}
    const total = Object.values(raw).reduce((sum, value) => sum + Number(value ?? 0), 0)
    return [5, 4, 3, 2, 1].map((value) => ({
      note: value,
      total: Number(raw[String(value)] ?? raw[value] ?? 0),
      pourcentage: total > 0 ? Math.round((Number(raw[String(value)] ?? raw[value] ?? 0) / total) * 100) : 0,
    }))
  }, [data?.distribution])

  const avisFiltres = useMemo(() => {
    if (filtre === 'tous') return avis
    if (filtre === 'low') return avis.filter((item) => item.note <= 3)
    return avis.filter((item) => item.note === filtre)
  }, [avis, filtre])

  const collegues = useMemo(
    () => (colleguesData?.items ?? []).filter((personnel) => personnel.id !== id).slice(0, 4),
    [colleguesData, id],
  )

  const competences = useMemo(() => {
    const raw = t('personnel.profil.competences', { returnObjects: true }) as unknown
    if (!raw || typeof raw !== 'object') return [] as string[]
    const list = (raw as Record<string, unknown>)[data?.typePersonnel ?? '']
    return Array.isArray(list) ? list.map((item) => String(item)) : []
  }, [data?.typePersonnel, t])

  const copierLien = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success(t('personnel.profil.lienCopie'))
    } catch {
      toast.error(t('personnel.profil.copieEchec', { defaultValue: 'Copie impossible. Vous pouvez copier l’adresse depuis votre navigateur.' }))
    }
  }

  const partager = async () => {
    if (!navigator.share) return copierLien()
    try {
      await navigator.share({ title: data ? personnelFullName(data) : 'MediSecours', url: window.location.href })
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      toast.error(t('personnel.profil.partageEchec', { defaultValue: 'Le partage n’a pas pu être ouvert. Utilisez « Copier le lien ».' }))
    }
  }

  const followLock = useRef(false)
  const [followPending, setFollowPending] = useState(false)

  const suivre = async () => {
    if (!data || followLock.current) return
    if (!mounted) return
    if (!isAuthenticated) {
      router.push(`/login?from=${encodeURIComponent(`/personnel/${data.id}`)}`)
      return
    }
    if (String(user?.id ?? '') === data.id) return

    const previous = { suis: Boolean(data.suis), abonnes: Number(data.abonnes ?? 0) }
    const next = !previous.suis
    followLock.current = true
    setFollowPending(true)
    await mutate((current) => current ? {
      ...current,
      suis: next,
      abonnes: Math.max(0, previous.abonnes + (next ? 1 : -1)),
    } : current, { revalidate: false })

    try {
      const res = next
        ? await api.post<{ abonnes?: number; suis?: boolean }>(`/api/personnels-publics/${data.id}/suivi`)
        : await api.delete<{ abonnes?: number; suis?: boolean }>(`/api/personnels-publics/${data.id}/suivi`)
      await mutate((current) => current ? {
        ...current,
        suis: Boolean(res.data?.suis ?? next),
        abonnes: Number(res.data?.abonnes ?? previous.abonnes + (next ? 1 : -1)),
      } : current, { revalidate: false })
      toast.success(next
        ? t('personnel.profil.suiviActif', { defaultValue: 'Vous suivez ce professionnel.' })
        : t('personnel.profil.suiviRetire', { defaultValue: 'Vous ne suivez plus ce professionnel.' }))
    } catch (err) {
      await mutate((current) => current ? { ...current, ...previous } : current, { revalidate: false })
      const detail = (err as { response?: { data?: { detail?: string; error?: string } } })?.response?.data
      toast.error(detail?.detail || detail?.error || t('personnel.profil.suiviErreur', { defaultValue: 'Impossible de mettre à jour votre abonnement.' }))
    } finally {
      followLock.current = false
      setFollowPending(false)
    }
  }

  if (isLoading) return <ProfileSkeleton />

  if (error || !data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F3F0E8] px-4 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-[#1E3A5F] ">
          <UserRound className="h-7 w-7" aria-hidden="true" />
        </span>
        <p className="mt-5 font-display text-2xl font-bold text-[#0F2C52]">{t('personnel.profil.introuvable')}</p>
        <p className="mt-2 max-w-md text-sm leading-6 text-[#6B7C93]">
          {t('personnel.profil.introuvableAide')}
        </p>
        <Link
          href="/personnels"
          className="mt-6 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#1E3A5F] px-5 text-sm font-semibold text-white transition hover:bg-[#142B44]"
        >
          {t('personnel.annuaire.retourAnnuaire')}
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    )
  }

  const fullName = personnelFullName(data)
  const initiales = personnelInitials(data)
  const peutPublier = isAuthenticated && String((user as any)?.id ?? '') === data.id
  const role = data.fonction || t(`personnel.annuaire.types.${data.typePersonnel}`)
  const typeEtablissement = data.etablissement?.type
  const etablissementType = typeEtablissement
    ? i18n.exists(`visitor.carte.type.${typeEtablissement.toLowerCase()}`)
      ? t(`visitor.carte.type.${typeEtablissement.toLowerCase()}`)
      : typeEtablissement.replaceAll('_', ' ')
    : null

  const socialLinks = [
    { url: data.siteWeb, label: t('personnel.profil.reseauSite'), icon: Globe },
    { url: data.linkedinUrl, label: 'LinkedIn', icon: Briefcase },
    { url: data.facebookUrl, label: 'Facebook', icon: Users },
    { url: data.instagramUrl, label: 'Instagram', icon: Camera },
    { url: data.xUrl, label: 'X', icon: AtSign },
    { url: data.tiktokUrl, label: 'TikTok', icon: Music2 },
    { url: data.youtubeUrl, label: 'YouTube', icon: Video },
  ].filter((item): item is { url: string; label: string; icon: typeof Globe } => Boolean(item.url))

  const notesFiltres: Array<{ key: 'tous' | 5 | 4 | 'low'; label: string; count: number }> = [
    { key: 'tous', label: t('personnel.profil.filtreTous'), count: avis.length },
    { key: 5, label: t('personnel.profil.filtreNote', { note: 5 }), count: avis.filter((item) => item.note === 5).length },
    { key: 4, label: t('personnel.profil.filtreNote', { note: 4 }), count: avis.filter((item) => item.note === 4).length },
    { key: 'low', label: t('personnel.profil.filtreBas'), count: avis.filter((item) => item.note <= 3).length },
  ]

  const reveal = reducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 14 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, margin: '-60px' },
        transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const },
      }

  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label={t('personnel.profil.retourAccueil')} className="shrink-0">
            <BrandLogo size="sm" priority />
          </Link>
          <span className="hidden h-5 w-px bg-[#DAD4C7] sm:block" aria-hidden="true" />
          <nav className="hidden items-center gap-1 sm:flex" aria-label={t('personnel.profil.navigation')}>
            <Link href="/personnels" className="rounded-lg px-3 py-2 text-[13px] font-semibold text-[#1E3A5F] hover:bg-[#ECE7DC]">
              {t('personnel.profil.navAnnuaire')}
            </Link>
            <Link href="/carte" className="rounded-lg px-3 py-2 text-[13px] font-medium text-[#5D6C80] hover:bg-[#ECE7DC] hover:text-[#1E3A5F]">
              {t('personnel.profil.navCarte')}
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLocale(locale === 'fr' ? 'en' : 'fr')}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold text-[#51617A] transition hover:bg-[#ECE7DC]"
              aria-label={t('personnel.profil.changerLangue')}
            >
              <Languages className="h-4 w-4" aria-hidden="true" />
              {locale}
            </button>
            <Link
              href="/personnel"
              className="hidden min-h-9 items-center rounded-full border border-[#D9D3C6] bg-white px-3.5 text-xs font-semibold text-[#1E3A5F] transition hover:border-[#BFC8D4] md:inline-flex"
            >
              {t('personnel.profil.navEspace')}
            </Link>
            <button
              type="button"
              onClick={() => void partager()}
              className={styles.primaryButton}
              aria-label={t('personnel.profil.partager')}
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('personnel.profil.partager')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 pb-12 pt-4 sm:px-6 lg:px-8">
        <nav className="flex items-center gap-1.5 text-[11px] font-medium text-[#7A8798]" aria-label={t('personnel.profil.filAriane')}>
          <Link href="/personnels" className="hover:text-[#1E3A5F]">
            {t('personnel.profil.navAnnuaire')}
          </Link>
          <ChevronRight className="h-3 w-3" aria-hidden="true" />
          <span className="truncate text-[#3F5168]">{fullName}</span>
        </nav>

        <motion.section
          initial={reducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className={styles.hero}
        >
          <div className={styles.cover}>
            {cover ? (
              <Image src={cover} alt="" fill unoptimized sizes="100vw" priority className="object-cover" />
            ) : null}
            {data.estEnLigne ? (
              <span className={styles.onlineBadge}>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
                {t('personnel.annuaire.enLigne')}
              </span>
            ) : null}
            <div className={styles.roleBadge}>
              <Stethoscope className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              {t(`personnel.annuaire.types.${data.typePersonnel}`)}
            </div>
          </div>

          <div className={styles.heroBody}>
            <div className={styles.identityLayout}>
              <div className={styles.identity}>
                <div className={styles.portrait}>
                  {photo ? (
                    <Image src={photo} alt={fullName} fill unoptimized sizes="144px" priority className="object-cover" onError={onPhotoError} />
                  ) : (
                    <span className="grid h-full w-full place-items-center">{initiales}</span>
                  )}
                </div>

                <div className="min-w-0 pb-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h1 className={styles.name}>
                      {fullName}
                    </h1>
                    {data.estValide ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-[#E7F7F0] px-2 py-1 text-[10px] font-bold text-[#14735A]"
                        title={t('personnel.profil.compteCertifie')}
                      >
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('personnel.profil.compteCertifie')}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-[13px] font-semibold text-[#14735A]">{role}</p>
                  {data.etablissement ? (
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#54647A]">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="h-4 w-4 shrink-0 text-[#7C8A9C]" aria-hidden="true" />
                        {data.etablissement.nom}
                      </span>
                      {data.etablissement.ville ? (
                        <span className="inline-flex items-center gap-1 text-[#7C8A9C]">
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          {data.etablissement.ville}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                  <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#7B889A]">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('personnel.profil.abonnes', { count: data.abonnes ?? 0 })}
                  </p>
                </div>
              </div>

              <div className={styles.actions}>
                {!peutPublier ? (
                  <button
                    type="button"
                    onClick={() => void suivre()}
                    disabled={followPending || !mounted}
                    aria-pressed={Boolean(data.suis)}
                    className={data.suis ? styles.secondaryButton : styles.primaryButton}
                  >
                    {data.suis ? <UserCheck className="h-4 w-4" aria-hidden="true" /> : <UserPlus className="h-4 w-4" aria-hidden="true" />}
                    {followPending
                      ? t('personnel.profil.suiviEnCours', { defaultValue: 'Mise à jour…' })
                      : data.suis
                        ? t('personnel.profil.suivi', { defaultValue: 'Suivi' })
                        : t('personnel.profil.suivre', { defaultValue: 'Suivre' })}
                  </button>
                ) : null}
                {data.etablissement ? (
                  <Link
                    href={`/carte?centre=${data.etablissement.id}`}
                    className={peutPublier ? styles.primaryButton : styles.secondaryButton}
                  >
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.profil.voirEtablissement')}
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => void copierLien()}
                  className={styles.secondaryButton}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.profil.copierLien')}
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-[#EEF1F4] pt-5 sm:grid-cols-4">
              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-[#0F2C52]">
                  {data.totalAvis > 0 ? data.noteMoyenne.toFixed(1) : '-'}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <Stars note={data.noteMoyenne} size="h-3.5 w-3.5" />
                </div>
                <p className="mt-1 text-[11px] font-medium text-[#7B889A]">{t('personnel.profil.heroNote')}</p>
              </div>
              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-[#0F2C52]">{data.totalAvis}</p>
                <p className="mt-1 text-[11px] font-medium text-[#7B889A]">{t('personnel.profil.heroAvis')}</p>
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-bold text-[#0F2C52]">{data.numeroOrdre || t('personnel.profil.nonRenseigne')}</p>
                <p className="mt-1 text-[11px] font-medium text-[#7B889A]">{t('personnel.profil.heroOrdre')}</p>
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-bold text-[#0F2C52]">
                  {data.etablissement?.nom ?? t('personnel.profil.etablissementIndependant')}
                </p>
                <p className="mt-1 text-[11px] font-medium text-[#7B889A]">{t('personnel.profil.heroLieu')}</p>
              </div>
            </div>
          </div>
        </motion.section>

        <nav
          className="sticky top-16 z-30 mt-4 flex gap-1 overflow-x-auto border-b border-[#DED8CB] bg-[#F3F0E8]/92 py-1.5 backdrop-blur-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label={t('personnel.profil.sections')}
        >
          {[
            { href: '#a-propos', label: t('personnel.profil.aPropos') },
            { href: '#activite', label: t('personnel.profil.activiteTitre') },
            { href: '#avis', label: t('personnel.profil.avisNav') },
          ].map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="shrink-0 rounded-lg px-3.5 py-2 text-[13px] font-semibold text-[#5D6C80] transition hover:bg-[#E9E4D9] hover:text-[#1E3A5F]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-5">
            <motion.section
              id="a-propos"
              {...reveal}
              className="scroll-mt-36 rounded-2xl border border-[#E1DCD0] bg-white p-5 sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#EAF0F7] text-[#1E3A5F]">
                  <UserRound className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold text-[#0F2C52]">{t('personnel.profil.aPropos')}</h2>
                  <p className="mt-1 text-[11px] text-[#8793A3]">{t('personnel.profil.aProposSousTitre')}</p>
                </div>
              </div>

              <p className="mt-4 text-[14px] leading-7 text-[#42556C]">
                {t('personnel.profil.aProposTexte', {
                  prenom: data.prenom,
                  etablissement: data.etablissement?.nom ?? t('personnel.profil.etablissementIndependant'),
                  role,
                })}
              </p>

              <dl className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {[
                  {
                    icon: Stethoscope,
                    label: t('personnel.profil.poste'),
                    value: t(`personnel.annuaire.types.${data.typePersonnel}`),
                  },
                  {
                    icon: Building2,
                    label: t('personnel.profil.parcoursEtablissement'),
                    value: data.etablissement?.nom ?? t('personnel.profil.etablissementIndependant'),
                  },
                  {
                    icon: ClipboardCheck,
                    label: t('personnel.profil.validation'),
                    value: data.estValide ? t('personnel.profil.validationValue') : t('personnel.profil.nonRenseigne'),
                  },
                  {
                    icon: ShieldCheck,
                    label: t('personnel.profil.parcoursOrdre'),
                    value: data.numeroOrdre || t('personnel.profil.nonRenseigne'),
                  },
                ].map((item) => {
                  const Icon = item.icon
                  return (
                    <div key={item.label} className="flex items-start gap-2.5">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#7C8A9C]" aria-hidden="true" />
                      <div className="min-w-0">
                        <dt className="text-[11px] font-medium text-[#8793A3]">{item.label}</dt>
                        <dd className="mt-0.5 text-[13px] font-semibold text-[#243950]">{item.value}</dd>
                      </div>
                    </div>
                  )
                })}
              </dl>

              {competences.length > 0 ? (
                <div className="mt-6 border-t border-[#EEF1F4] pt-5">
                  <h3 className="text-[13px] font-semibold text-[#243950]">{t('personnel.profil.competencesTitre')}</h3>
                  <p className="mt-1 text-[11px] text-[#8793A3]">{t('personnel.profil.competencesIntro')}</p>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {competences.map((competence) => (
                      <li key={competence} className="flex items-start gap-2 text-[13px] leading-6 text-[#42556C]">
                        <CheckCircle2 className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        {competence}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </motion.section>

            <PersonnelActivityFeed
              key={data.id}
              personnelId={data.id}
              personnelName={fullName}
              personnelRole={role}
              personnelPhoto={data.photoProfil}
              canPublish={peutPublier}
              etablissementId={data.etablissement?.id ?? null}
            />

            <motion.section
              id="avis"
              {...reveal}
              className={styles.reviews}
              aria-labelledby="avis-titre"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="avis-titre" className="font-display text-lg font-bold text-[#0F2C52]">{t('personnel.profil.avisNav')}</h2>
                  <p className="mt-1 text-[11px] text-[#8793A3]">{t('personnel.profil.avisSousTitre')}</p>
                </div>
                {data.totalAvis > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7E5] px-3 py-1.5 text-[11px] font-semibold text-[#8A5A00]">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                    {data.noteMoyenne.toFixed(1)} / 5
                  </span>
                ) : null}
              </div>

              <div className="mt-5 grid gap-6 sm:grid-cols-[170px_minmax(0,1fr)]">
                <div>
                  <p className="font-display text-5xl font-bold leading-none tabular-nums text-[#0F2C52]">
                    {data.totalAvis > 0 ? data.noteMoyenne.toFixed(1) : '-'}
                  </p>
                  <div className="mt-2">
                    <Stars note={data.noteMoyenne} />
                  </div>
                  <p className="mt-1.5 text-[11px] font-medium text-[#8793A3]">
                    {data.totalAvis > 0 ? t('personnel.profil.avisCount', { count: data.totalAvis }) : t('personnel.profil.pasEncoreNote')}
                  </p>
                </div>

                <ul className="space-y-2" aria-label={t('personnel.profil.repartition')}>
                  {distribution.map((ligne) => (
                    <li key={ligne.note} className="flex items-center gap-2.5 text-[11px]">
                      <span className="w-8 shrink-0 text-right font-semibold text-[#607086]">{ligne.note}★</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#EDF1F5]">
                        <span className="block h-full rounded-full bg-[#F0B429]" style={{ width: `${ligne.pourcentage}%` }} />
                      </span>
                      <span className="w-6 shrink-0 text-right tabular-nums text-[#8793A3]">{ligne.total}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {!mounted ? (
                <p className={styles.notice} role="status">{t('personnel.profil.sessionChargement', { defaultValue: 'Vérification de votre connexion…' })}</p>
              ) : patientId ? (
                <>
                  {eligibiliteLoading ? (
                    <p className={styles.notice} role="status"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />{t('personnel.profil.avisChargement', { defaultValue: 'Chargement de votre avis…' })}</p>
                  ) : null}
                  {eligibiliteError ? (
                    <div className={styles.notice}>
                      <p role="alert">{t('personnel.profil.eligibiliteEchec', { defaultValue: 'Impossible de vérifier votre droit à laisser un avis. Vérifiez votre connexion puis réessayez.' })}</p>
                      <button type="button" disabled={eligibiliteValidating} onClick={() => void mutateEligibilite().catch(() => undefined)} className={styles.secondaryButton}>
                        {t('personnel.profil.avisReessayer', { defaultValue: 'Réessayer' })}
                      </button>
                    </div>
                  ) : null}
                  {eligibilite && (eligibilite.eligible || monAvis) ? (
                    <PersonnelReviewForm
                      key={JSON.stringify([patientId, data.id, monAvis?.id, monAvis?.note, monAvis?.updatedAt ?? monAvis?.createdAt, monAvis?.commentaire])}
                      personnelId={data.id}
                      monAvis={monAvis}
                      onSaved={saveReview}
                      onDeleted={deleteReview}
                    />
                  ) : eligibilite && !eligibiliteError ? (
                    <p className={styles.notice}>{eligibilite.raison || t('personnel.profil.avisNonEligible', { defaultValue: 'Vous pourrez laisser un avis après une prise en charge par ce professionnel.' })}</p>
                  ) : null}
                </>
              ) : !isAuthenticated ? (
                <div className={styles.notice}>
                  <p>{t('personnel.profil.connectezPourNoter')}</p>
                  <Link href={`/login?from=${encodeURIComponent(`/personnel/${data.id}#avis`)}`} className={styles.secondaryButton}>
                    {t('personnel.profil.seConnecter')}
                  </Link>
                </div>
              ) : (
                <p className={styles.notice}>{t('personnel.profil.reservePatients')}</p>
              )}
              {refreshErrorFor === reviewIdentity ? (
                <div className={styles.notice}>
                  <p role="status">{t('personnel.profil.avisActualisationEchec', { defaultValue: 'Modification enregistrée. La liste n’a pas pu être actualisée.' })}</p>
                  <button type="button" className={styles.secondaryButton} disabled={refreshPending} onClick={() => void refreshReviews()}>
                    {t('personnel.profil.avisReessayer', { defaultValue: 'Réessayer' })}
                  </button>
                </div>
              ) : null}

              <div className="mt-6 border-t border-[#EEF1F4] pt-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[13px] font-semibold text-[#243950]">{t('personnel.profil.avisListeTitre')}</h3>
                    <p className="mt-0.5 text-[11px] text-[#8793A3]">{t('personnel.profil.avisSousTitre')}</p>
                  </div>
                  {avis.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('personnel.profil.avisFiltreLabel', { defaultValue: 'Filtrer les avis par note' })}>
                      {notesFiltres.map((filtreOption) => (
                        <button
                          key={String(filtreOption.key)}
                          type="button"
                          onClick={() => setFiltre(filtreOption.key)}
                          aria-pressed={filtre === filtreOption.key}
                          className={`inline-flex min-h-8 items-center rounded-full px-2.5 text-[11px] font-semibold transition ${
                            filtre === filtreOption.key
                              ? 'bg-[#1E3A5F] text-white'
                              : 'bg-[#F1F4F7] text-[#5D6C80] hover:bg-[#E7ECF1]'
                          }`}
                        >
                          {filtreOption.label}
                          <span className={`ml-1.5 tabular-nums ${filtre === filtreOption.key ? 'text-white/60' : 'text-[#98A3B1]'}`}>
                            {filtreOption.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="mt-4">
                  {avisFiltres.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#DDE2E8] px-5 py-10 text-center">
                      <MessageSquareText className="mx-auto h-6 w-6 text-[#B3BCC8]" aria-hidden="true" />
                      <p className="mt-3 text-[13px] font-semibold text-[#4B5B71]">
                        {avis.length === 0
                          ? t('personnel.profil.aucunAvis')
                          : t('personnel.profil.avisFiltreVide', { defaultValue: 'Aucun avis ne correspond à ce filtre.' })}
                      </p>
                      <p className="mx-auto mt-1 max-w-sm text-[11px] leading-5 text-[#8793A3]">
                        {avis.length === 0
                          ? t('personnel.profil.avisVide', { defaultValue: 'Les avis apparaîtront ici après une prise en charge.' })
                          : t('personnel.profil.avisFiltreVideTexte', { defaultValue: 'Essayez une autre note pour consulter les autres avis.' })}
                      </p>
                    </div>
                  ) : (
                    <div>
                      {avisFiltres.map((item, index) => (
                        <article
                          key={item.id}
                          className={`flex min-w-0 items-start gap-3 py-4 ${index > 0 ? 'border-t border-[#EEF1F4]' : 'pt-0'}`}
                        >
                          <ReviewAvatar nom={item.auteurNom ?? 'P'} photo={item.auteurPhoto} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <p className="min-w-0 break-words text-[13px] font-semibold text-[#142B44]">
                                {item.auteurNom ?? t('personnel.profil.patientAnonyme')}
                              </p>
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#7B889A]">
                                <BadgeCheck className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                                {t('personnel.profil.avisVerifie')}
                              </span>
                              <time dateTime={item.createdAt} className="ml-auto shrink-0 text-[10px] text-[#98A3B1]">
                                {new Date(item.createdAt).toLocaleDateString(dateLocale, {
                                  day: 'numeric',
                                  month: 'long',
                                  year: 'numeric',
                                })}
                              </time>
                            </div>
                            <div className="mt-1">
                              <Stars note={item.note} size="h-3.5 w-3.5" />
                            </div>
                            {item.commentaire ? (
                              <p className="mt-2 whitespace-pre-wrap break-words text-[13px] leading-6 text-[#42556C]">
                                {item.commentaire}
                              </p>
                            ) : null}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.section>

          </div>

          <aside className="min-w-0 space-y-5">
            {data.etablissement ? (
              <section className="rounded-2xl border border-[#E1DCD0] bg-white p-5">
                <h2 className="font-display text-[15px] font-bold text-[#0F2C52]">{t('personnel.profil.etablissement')}</h2>
                <div className="mt-4 flex items-start gap-3">
                  <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-[#E8ECF1] bg-[#F7F9FB] text-[#1E3A5F]">
                    {logo ? (
                      <Image src={logo} alt="" width={48} height={48} unoptimized className="h-full w-full object-contain p-1.5" />
                    ) : (
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold leading-5 text-[#142B44]">{data.etablissement.nom}</p>
                    <p className="mt-0.5 text-[11px] text-[#7B889A]">
                      {[etablissementType, data.etablissement.ville].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
                <Link
                  href={`/carte?centre=${data.etablissement.id}`}
                  className="mt-4 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#D9E0E8] text-[12px] font-semibold text-[#1E3A5F] transition hover:bg-[#F7F9FB]"
                >
                  {t('personnel.profil.voirSurLaCarte')}
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </section>
            ) : null}

            {socialLinks.length > 0 ? (
              <section className="rounded-2xl border border-[#E1DCD0] bg-white p-5">
                <h2 className="font-display text-[15px] font-bold text-[#0F2C52]">{t('personnel.profil.reseauxTitre')}</h2>
                <ul className="mt-3 space-y-1">
                  {socialLinks.map((link) => {
                    const Icon = link.icon
                    return (
                      <li key={link.label}>
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-10 items-center gap-2.5 rounded-lg px-2 text-[12px] font-medium text-[#42556C] transition hover:bg-[#F4F6F8] hover:text-[#0F2C52]"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-[#7C8A9C]" aria-hidden="true" />
                          {link.label}
                          <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-[#A9B3C0]" aria-hidden="true" />
                        </a>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ) : null}

            <section className="rounded-2xl border border-[#DDE8E2] bg-[#F4FAF7] p-5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-emerald-700 ">
                  <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[13px] font-semibold text-[#165C48]">{t('personnel.profil.confianceTitre')}</h2>
                  <p className="text-[10px] text-[#5E8A7C]">{t('personnel.profil.confianceSousTitre')}</p>
                </div>
              </div>
              <ul className="mt-4 space-y-2.5">
                {[
                  t('personnel.profil.confiancePoint1'),
                  t('personnel.profil.confiancePoint2'),
                  t('personnel.profil.confiancePoint3'),
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2 text-[12px] leading-5 text-[#3C6B5D]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
              {data.numeroOrdre ? (
                <p className="mt-4 rounded-lg border border-[#D7E8E0] bg-white px-3 py-2 text-[11px] text-[#4B6B60]">
                  <span className="font-semibold text-[#165C48]">{t('personnel.profil.parcoursOrdre')} :</span>{' '}
                  {data.numeroOrdre}
                </p>
              ) : null}
            </section>

            <section className="rounded-2xl border border-[#E1DCD0] bg-white p-5">
              <h2 className="font-display text-[15px] font-bold text-[#0F2C52]">{t('personnel.profil.partagerProfil')}</h2>
              <p className="mt-2 text-[11px] leading-5 text-[#7B889A]">{t('personnel.profil.partagerTexte')}</p>
              <button
                type="button"
                onClick={() => void partager()}
                className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#F1F4F7] text-[12px] font-semibold text-[#1E3A5F] transition hover:bg-[#E7ECF1]"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.profil.copierLien')}
              </button>
            </section>

            {collegues.length > 0 ? (
              <section className="rounded-2xl border border-[#E1DCD0] bg-white p-4">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="inline-flex items-center gap-2 font-display text-[15px] font-bold text-[#0F2C52]">
                    <Users className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                    {t('personnel.profil.collegues')}
                  </h2>
                  {data.etablissement ? (
                    <Link href={`/personnels?centre=${data.etablissement.id}`} className="text-[11px] font-semibold text-[#1E3A5F] hover:underline">
                      {t('personnel.profil.voirTous')}
                    </Link>
                  ) : null}
                </div>
                <div className="mt-2 space-y-0.5">
                  {collegues.map((collegue) => (
                    <ColleagueRow key={collegue.id} personnel={collegue} />
                  ))}
                </div>
              </section>
            ) : null}

            <section className="rounded-2xl border border-[#E1DCD0] bg-white p-5">
              <div className="flex items-center gap-2 text-[11px] font-medium text-[#7B889A]">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.profil.profilPublicDepuis')}
              </div>
              <p className="mt-2 text-[11px] leading-5 text-[#98A3B1]">{t('personnel.profil.profilPublicNote')}</p>
            </section>
          </aside>
        </div>
      </main>

      <DashboardFooter />
    </div>
  )
}
