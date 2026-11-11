'use client'

import { use, useCallback, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR, { mutate as globalMutate } from 'swr'
import { motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Globe,
  Heart,
  Languages,
  Loader2,
  Mail,
  MapPin,
  MessageSquareText,
  Navigation,
  Phone,
  Send,
  Share2,
  ShieldCheck,
  Star,
  Stethoscope,
  Users,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import BrandLogo from '@/components/layout/BrandLogo'
import DashboardFooter from '@/components/layout/DashboardFooter'
import { ReviewAvatar } from '@/components/carte/ReviewMedia'
import EstablishmentAnnouncements from '@/components/personnel/EstablishmentAnnouncements'
import PersonnelActivityFeed from '@/components/personnel/PersonnelActivityFeed'
import { useAuth } from '@/hooks/useAuth'
import { useLocale } from '@/hooks/useLocale'
import { usePhotoSrc } from '@/hooks/usePhotoSrc'
import { useToast } from '@/components/ui/Toast'
import { extractAvisList } from '@/lib/api'
import { FAVORIS_KEY } from '@/lib/keys'
import { fetcher, fetcherIds } from '@/lib/fetcher'
import { trackInteraction } from '@/lib/track'
import {
  getEtablissementPhoto,
  getServicesList,
  getSpecialitesList,
  toGoogleMapsUrl,
  type Avis,
  type FicheCentre,
  type MedecinFiche,
} from '@/lib/carte'
import type { PersonnelPublic } from '@/lib/personnel'
import { personnelFullName, personnelInitials } from '@/lib/personnel'
import styles from './etablissement.module.css'

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']

type PersonnelsResponse = { items: PersonnelPublic[] }
type MedecinsResponse = { 'hydra:member'?: Array<{ medecin?: MedecinFiche }> } | Array<{ medecin?: MedecinFiche }>

/** 5 January 2026 is a Monday, so the index lines up with the stored day keys. */
function dayLabel(index: number, locale: string): string {
  return new Date(2026, 0, 5 + index).toLocaleDateString(locale, { weekday: 'long' })
}

function scheduleText(entry: { open?: string | null; close?: string | null; closed?: boolean } | undefined, closedLabel: string): string {
  if (!entry || entry.closed) return closedLabel
  if (!entry.open || !entry.close) return '-'
  return `${entry.open} - ${entry.close}`
}

function Stars({ note, size = 'h-4 w-4' }: { note: number; size?: string }) {
  const { t } = useTranslation()
  return (
    <span className="inline-flex gap-0.5" aria-label={t('personnel.profil.noteAria', { note })}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`${size} ${value <= Math.round(note) ? 'fill-amber-400 text-amber-400' : 'text-[#D7DCE3]'}`}
          aria-hidden="true"
        />
      ))}
    </span>
  )
}

function TeamRow({ href, name, role, photo, initials, icon }: {
  href: string | null
  name: string
  role: string
  photo?: string | null
  initials: string
  icon?: 'doctor' | 'staff'
}) {
  const { src, onError } = usePhotoSrc(photo)
  const body = (
    <>
      <span className={styles.teamAvatar}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- uploaded avatar with initials fallback
          <img src={src} alt="" loading="lazy" onError={onError} />
        ) : icon === 'doctor' ? (
          <Stethoscope className="h-4 w-4" aria-hidden="true" />
        ) : (
          <span aria-hidden="true">{initials}</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${styles.teamName}`}>{name}</span>
        <span className={`block truncate ${styles.teamRole}`}>{role}</span>
      </span>
      {href ? <ChevronRight className="h-4 w-4 shrink-0 text-[#B2BCC9]" aria-hidden="true" /> : null}
    </>
  )
  return href
    ? <Link href={href} className={styles.teamRow}>{body}</Link>
    : <div className={styles.teamRow}>{body}</div>
}

export default function EtablissementPublicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const centreId = Number(id)
  const router = useRouter()
  const { t, i18n } = useTranslation()
  const { locale, setLocale } = useLocale()
  const reducedMotion = useReducedMotion()
  const toast = useToast()
  const { user, isAuthenticated, mounted } = useAuth()
  const dateLocale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const [reviewNote, setReviewNote] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [showReviewForm, setShowReviewForm] = useState(false)
  const [submittingReview, setSubmittingReview] = useState(false)

  const validId = Number.isFinite(centreId) && centreId > 0

  const { data: fiche, isLoading, error, mutate: mutateFiche } = useSWR<FicheCentre>(
    validId ? `/api/centre_de_santes/${centreId}/fiche` : null,
    (url: string) => fetcher(url) as Promise<FicheCentre>,
    { revalidateOnFocus: false },
  )
  const centre = fiche

  const { data: avisData, mutate: mutateAvis } = useSWR(
    validId ? `/api/etablissements/${centreId}/avis?itemsPerPage=100` : null,
    fetcher,
  )
  const avisList = useMemo<Avis[]>(() => extractAvisList<Avis>(avisData), [avisData])

  const { data: medecinsData } = useSWR<MedecinsResponse>(
    validId ? `/api/affiliation_medecins?etablissement=${centreId}&statut=ACCEPTEE` : null,
    (url: string) => fetcher(url).catch(() => null),
  )
  const medecins = useMemo<MedecinFiche[]>(() => {
    if (!medecinsData) return []
    const raw = Array.isArray(medecinsData) ? medecinsData : medecinsData['hydra:member'] ?? []
    return raw.map((entry) => entry.medecin).filter((entry): entry is MedecinFiche => Boolean(entry))
  }, [medecinsData])

  const { data: personnelsData } = useSWR<PersonnelsResponse>(
    validId ? `/api/personnels-publics?centre=${centreId}&limit=24` : null,
    (url: string) => fetcher(url).catch(() => null),
  )
  const personnels = useMemo<PersonnelPublic[]>(
    () => (Array.isArray(personnelsData?.items) ? personnelsData.items : []),
    [personnelsData],
  )

  const { data: favoris, mutate: mutateFavoris } = useSWR<number[]>(isAuthenticated ? FAVORIS_KEY : null, fetcherIds)
  const favoriteIds = Array.isArray(favoris) ? favoris : []
  const isFavorite = favoriteIds.includes(centreId)

  const { src: logo, onError: onLogoError } = usePhotoSrc(centre?.logoUrl)
  const { src: cover } = usePhotoSrc(centre ? getEtablissementPhoto(centre) : null)

  const services = useMemo(() => (centre ? getServicesList(centre) : []), [centre])
  const specialites = useMemo(() => (centre ? getSpecialitesList(centre) : []), [centre])
  const equipements = useMemo(() => {
    if (!centre?.equipements) return []
    return Array.isArray(centre.equipements)
      ? centre.equipements.map(String).filter(Boolean)
      : String(centre.equipements).split(',').map((value) => value.trim()).filter(Boolean)
  }, [centre])

  const doorHours = centre?.horairesDetails?.weekly
  const serviceSchedules = centre?.horairesDetails?.services ?? []

  const myExistingReview = useMemo(() => {
    const uid = (user as { id?: string } | null)?.id
    if (!uid) return null
    return avisList.find((item) => (item as unknown as { user?: { id?: string }; userId?: string }).user?.id === uid
      || (item as unknown as { userId?: string }).userId === uid) ?? null
  }, [avisList, user])

  const typeLabel = centre
    ? (i18n.exists(`visitor.carte.type.${centre.type}`)
      ? t(`visitor.carte.type.${centre.type}`)
      : (centre.type ?? '').replaceAll('_', ' '))
    : ''

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success(t('personnel.profil.lienCopie'))
    } catch {
      toast.error(t('personnel.profil.copieEchec', { defaultValue: 'Copie impossible depuis ce navigateur.' }))
    }
  }

  async function share() {
    if (!navigator.share) return copyLink()
    try {
      await navigator.share({ title: centre?.nom ?? 'MediSecours', url: window.location.href })
      trackInteraction(centreId, 'partage')
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      toast.error(t('personnel.profil.partageEchec', { defaultValue: 'Le partage n’a pas pu être ouvert.' }))
    }
  }

  const toggleFavorite = useCallback(async () => {
    if (!isAuthenticated || !centre) {
      router.push(`/login?from=${encodeURIComponent(`/etablissements/${centreId}`)}`)
      return
    }
    try {
      if (isFavorite) await api.delete(`/api/carte/saved/${centreId}`)
      else {
        await api.put(`/api/carte/saved/${centreId}`)
        trackInteraction(centreId, 'sauvegarde')
      }
      await mutateFavoris()
    } catch {
      toast.error(t('personnel.profil.activite.impossible'))
    }
  }, [centre, centreId, isAuthenticated, isFavorite, mutateFavoris, router, t, toast])

  const toggleReviewForm = useCallback(() => {
    if (showReviewForm) {
      setShowReviewForm(false)
      return
    }
    if (myExistingReview) {
      setReviewNote(myExistingReview.note)
      setReviewComment(myExistingReview.commentaire ?? '')
    }
    setShowReviewForm(true)
  }, [myExistingReview, showReviewForm])

  const submitReview = useCallback(async () => {
    if (!isAuthenticated || !centre || submittingReview) return
    if (reviewComment.trim().length < 5) {
      toast.error(t('patient.fiche.reviewError'))
      return
    }
    setSubmittingReview(true)
    try {
      const payload = { note: reviewNote, commentaire: reviewComment.trim() }
      if (myExistingReview) {
        await api.patch(`/api/avis_etablissements/${myExistingReview.id}`, payload)
      } else {
        await api.post('/api/avis_etablissements', {
          etablissement: `/api/centre_de_santes/${centreId}`,
          ...payload,
        })
      }
      trackInteraction(centreId, 'avis', { note: reviewNote })
      toast.success(myExistingReview ? t('patient.fiche.reviewUpdated') : t('patient.fiche.reviewPublished'))
      setShowReviewForm(false)
      setReviewComment('')
      await Promise.all([
        mutateAvis(),
        mutateFiche(),
        globalMutate((key) => typeof key === 'string' && key.includes('/api/avis_etablissements')),
      ])
    } catch {
      toast.error(t('patient.fiche.reviewError'))
    } finally {
      setSubmittingReview(false)
    }
  }, [centre, centreId, isAuthenticated, mutateAvis, mutateFiche, myExistingReview, reviewComment, reviewNote, submittingReview, t, toast])

  if (isLoading) {
    return (
      <div className={styles.page}>
        <div className="flex min-h-dvh items-center justify-center">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#4c5f75]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t('patient.fiche.loading', { defaultValue: "Chargement de l'établissement" })}
          </p>
        </div>
      </div>
    )
  }

  if (error || !centre) {
    return (
      <div className={styles.page}>
        <div className="flex min-h-dvh flex-col items-center justify-center text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-[#1E3A5F]">
            <Building2 className="h-7 w-7" aria-hidden="true" />
          </span>
          <p className="mt-5 font-display text-2xl font-semibold text-[#0F2C52]">{t('patient.fiche.notFound')}</p>
          <p className="mt-2 max-w-md text-sm leading-6 text-[#6B7C93]">
            {t('patient.fiche.notFoundAide', { defaultValue: "Cet établissement n'existe pas ou n'est plus publié." })}
          </p>
          <Link href="/centres" className="mt-6 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#1E3A5F] px-5 text-sm font-semibold text-white transition hover:bg-[#142B44]">
            {t('patient.fiche.backToList')}
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    )
  }

  const reveal = reducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 14 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, margin: '-60px' },
        transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const },
      }

  const address = [centre.adresse, centre.quartier, centre.ville, centre.region].filter(Boolean).join(', ')
  const canPublishAsEstablishment = mounted && isAuthenticated

  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div className="flex h-16 w-full items-center gap-3">
          <Link href="/" aria-label={t('personnel.profil.retourAccueil')} className="shrink-0 pl-4">
            <BrandLogo size="sm" priority />
          </Link>
          <span className="hidden h-5 w-px bg-[#DAD4C7] sm:block" aria-hidden="true" />
          <nav className="hidden items-center gap-1 sm:flex" aria-label={t('personnel.profil.navigation')}>
            <Link href="/centres" className="rounded-lg px-3 py-2 text-[13px] font-semibold text-[#1E3A5F] hover:bg-[#ECE7DC]">
              {t('personnel.profil.navEtablissements', { defaultValue: 'Établissements' })}
            </Link>
            <Link href="/personnels" className="rounded-lg px-3 py-2 text-[13px] font-medium text-[#5D6C80] hover:bg-[#ECE7DC] hover:text-[#1E3A5F]">
              {t('personnel.profil.navAnnuaire')}
            </Link>
            <Link href="/carte" className="rounded-lg px-3 py-2 text-[13px] font-medium text-[#5D6C80] hover:bg-[#ECE7DC] hover:text-[#1E3A5F]">
              {t('personnel.profil.navCarte')}
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-1.5 pr-4">
            <button
              type="button"
              onClick={() => setLocale(locale === 'fr' ? 'en' : 'fr')}
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold text-[#51617A] transition hover:bg-[#ECE7DC]"
              aria-label={t('personnel.profil.changerLangue')}
            >
              <Languages className="h-4 w-4" aria-hidden="true" />
              {locale}
            </button>
            <Link href="/espace-etablissement" className="hidden min-h-9 items-center rounded-full border border-[#D9D3C6] bg-white px-3.5 text-xs font-semibold text-[#1E3A5F] transition hover:border-[#BFC8D4] md:inline-flex">
              {t('personnel.profil.navEspace', { defaultValue: 'Mon espace' })}
            </Link>
            <button type="button" onClick={() => void share()} className={styles.primaryButton} aria-label={t('personnel.profil.partager')}>
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t('personnel.profil.partager')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="w-full pb-12 pt-4">
        <nav className="flex items-center gap-1.5 px-1 text-[11px] font-medium text-[#7A8798]" aria-label={t('personnel.profil.filAriane')}>
          <Link href="/centres" className="hover:text-[#1E3A5F]">
            {t('personnel.profil.navEtablissements', { defaultValue: 'Établissements' })}
          </Link>
          <ChevronRight className="h-3 w-3" aria-hidden="true" />
          <span className="truncate text-[#3F5168]">{centre.nom}</span>
        </nav>

        <motion.section
          initial={reducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className={styles.hero}
        >
          <div className={styles.cover}>
            {cover ? <Image src={cover} alt="" fill unoptimized sizes="100vw" priority className="object-cover" /> : null}
            <span className={`${styles.coverBadge} ${styles.coverBadgeTop}`}>
              <Building2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              {typeLabel}
            </span>
            {centre.urgences24h ? (
              <span className={`${styles.coverBadge} ${styles.coverBadgeBottom}`}>
                <AlertCircle className="h-3.5 w-3.5 text-red-300" aria-hidden="true" />
                {t('patient.etablissements.urgencies24h')}
              </span>
            ) : null}
          </div>

          <div className={styles.heroBody}>
            <div className={styles.identityLayout}>
              <div className={styles.identity}>
                <div className={styles.logoWrap}>
                  {logo ? (
                    <Image src={logo} alt={centre.nom} fill unoptimized sizes="132px" className="object-cover" onError={onLogoError} />
                  ) : (
                    <span className="grid h-full w-full place-items-center"><Building2 className="h-9 w-9" aria-hidden="true" /></span>
                  )}
                </div>
                <div className={styles.identityText}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h1 className={styles.name}>{centre.nom}</h1>
                    {centre.verificationStatut === 'verifie' || centre.verificationStatut === 'VERIFIE' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F7F0] px-2 py-1 text-[11px] font-semibold text-[#14735A]">
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('personnel.profil.compteCertifie')}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#54647A]">
                    {address ? (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 shrink-0 text-[#7C8A9C]" aria-hidden="true" />
                        {address}
                      </span>
                    ) : null}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] font-medium text-[#7B889A]">
                    {centre.noteMoyenne != null ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                        <span className="tabular-nums text-[#3F5168]">{centre.noteMoyenne.toFixed(1)}</span>
                        {t('patient.etablissements.reviewsCount', { count: centre.totalAvis ?? avisList.length })}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('etablissement.public.equipeCount', { count: medecins.length + personnels.length, defaultValue: '{{count}} professionnel(s) affilié(s)' })}
                    </span>
                    {centre.teleconsultation ? (
                      <span className="inline-flex items-center gap-1.5 text-[#14735A]">
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('patient.etablissements.teleconsultation')}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className={styles.actions}>
                <button type="button" onClick={() => void toggleFavorite()} className={styles.primaryButton} aria-pressed={isFavorite}>
                  <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} aria-hidden="true" />
                  {isFavorite ? t('patient.etablissements.favoriteRemove') : t('patient.etablissements.favoriteAdd')}
                </button>
                {centre.telephone ? (
                  <a href={`tel:${centre.telephone}`} onClick={() => trackInteraction(centreId, 'telephone')} className={styles.secondaryButton}>
                    <Phone className="h-4 w-4" aria-hidden="true" />
                    {t('patient.etablissements.call')}
                  </a>
                ) : null}
                <button type="button" onClick={() => void copyLink()} className={styles.secondaryButton}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.profil.copierLien')}
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-[#EEF1F4] pt-5 sm:grid-cols-4">
              <div>
                <p className="font-display text-2xl font-semibold tabular-nums text-[#0F2C52]">
                  {centre.noteMoyenne != null && (centre.totalAvis ?? 0) > 0 ? centre.noteMoyenne.toFixed(1) : '-'}
                </p>
                <div className="mt-1"><Stars note={centre.noteMoyenne ?? 0} size="h-3.5 w-3.5" /></div>
                <p className="mt-1 text-[11px] font-medium text-[#7B889A]">{t('personnel.profil.heroNote')}</p>
              </div>
              <div>
                <p className="font-display text-2xl font-semibold tabular-nums text-[#0F2C52]">{centre.totalAvis ?? avisList.length}</p>
                <p className="mt-1 text-[11px] font-medium text-[#7B889A]">{t('personnel.profil.heroAvis')}</p>
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-semibold text-[#0F2C52]">{centre.ville ?? t('personnel.profil.nonRenseigne')}</p>
                <p className="mt-1 text-[11px] font-medium text-[#7B889A]">{t('patient.fiche.city', { defaultValue: 'Ville' })}</p>
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-semibold text-[#0F2C52]">
                  {doorHours ? (Object.values(doorHours).some((entry) => entry && !entry.closed) ? t('etablissement.public.porteOuverte', { defaultValue: 'Portes avec horaires' }) : t('etablissement.public.porteFermee', { defaultValue: 'Sur rendez-vous' })) : t('personnel.profil.nonRenseigne')}
                </p>
                <p className="mt-1 text-[11px] font-medium text-[#7B889A]">{t('etablissement.public.accesPortes', { defaultValue: 'Accueil et portes' })}</p>
              </div>
            </div>
          </div>
        </motion.section>

        <nav
          className="sticky top-16 z-30 mt-4 flex gap-1 overflow-x-auto border-b border-[#DED8CB] bg-[#F3F0E8]/92 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label={t('personnel.profil.sections')}
        >
          {[
            { href: '#a-propos', label: t('personnel.profil.aPropos') },
            { href: '#activite', label: t('personnel.profil.activiteTitre', { defaultValue: 'Publications' }) },
            { href: '#annonces', label: t('personnel.profil.annonces.titre', { defaultValue: 'Annonces' }) },
            { href: '#services', label: t('patient.fiche.services', { defaultValue: 'Services et horaires' }) },
            { href: '#equipe', label: t('patient.fiche.team', { defaultValue: 'Équipe' }) },
            { href: '#avis', label: t('personnel.profil.avisNav') },
          ].map((item) => (
            <a key={item.href} href={item.href} className="shrink-0 rounded-lg px-3.5 py-2 text-[13px] font-semibold text-[#5D6C80] transition hover:bg-[#E9E4D9] hover:text-[#1E3A5F]">
              {item.label}
            </a>
          ))}
        </nav>

        {isAuthenticated ? (
          <div className={`${styles.card} mt-4 flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#142B44]">{t('patient.fiche.requestConsultation')}</p>
              <p className="mt-0.5 text-[12px] text-[#7B889A]">{t('patient.fiche.requestConsultationDesc')}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                trackInteraction(centreId, 'service')
                router.push(`/patient/consultations?new=1&etablissement=${centreId}`)
              }}
              className={styles.primaryButton}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {t('patient.fiche.requestConsultation')}
            </button>
          </div>
        ) : null}

        <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-5">
            <motion.section id="a-propos" {...reveal} className={styles.card}>
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#EAF0F7] text-[#1E3A5F]">
                  <Building2 className="h-[20px] w-[20px]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className={styles.cardTitle}>{t('personnel.profil.aPropos')}</h2>
                  <p className={styles.cardIntro}>{t('etablissement.public.aProposIntro', { defaultValue: 'Mission, services et informations pratiques de la structure.' })}</p>
                </div>
              </div>

              {centre.description ? (
                <p className="mt-4 whitespace-pre-wrap text-[14px] leading-7 text-[#42556C]">{centre.description}</p>
              ) : null}

              <dl className={styles.definitionGrid}>
                <div>
                  <dt className={styles.definitionTerm}>{t('etablissement.public.type', { defaultValue: 'Type de structure' })}</dt>
                  <dd className={styles.definitionValue}>{typeLabel}</dd>
                </div>
                <div>
                  <dt className={styles.definitionTerm}>{t('etablissement.public.adresse', { defaultValue: 'Adresse' })}</dt>
                  <dd className={styles.definitionValue}>{address || t('personnel.profil.nonRenseigne')}</dd>
                </div>
                <div>
                  <dt className={styles.definitionTerm}>{t('etablissement.public.telephone', { defaultValue: 'Téléphone' })}</dt>
                  <dd className={styles.definitionValue}>{centre.telephone || t('personnel.profil.nonRenseigne')}</dd>
                </div>
                <div>
                  <dt className={styles.definitionTerm}>{t('etablissement.public.email', { defaultValue: 'E-mail' })}</dt>
                  <dd className={styles.definitionValue}>{centre.email || t('personnel.profil.nonRenseigne')}</dd>
                </div>
              </dl>

              {specialites.length > 0 ? (
                <div className="mt-5 border-t border-[#EEF1F4] pt-4">
                  <h3 className="text-[13px] font-semibold text-[#243950]">{t('patient.fiche.specialites')}</h3>
                  <div className={styles.chips}>
                    {specialites.map((specialite) => <span key={specialite} className={styles.chip}>{specialite}</span>)}
                  </div>
                </div>
              ) : null}

              {services.length > 0 ? (
                <div className="mt-5 border-t border-[#EEF1F4] pt-4">
                  <h3 className="text-[13px] font-semibold text-[#243950]">{t('patient.fiche.services')}</h3>
                  <div className={styles.chips}>
                    {services.map((service) => <span key={service} className={styles.chip}>{service}</span>)}
                  </div>
                </div>
              ) : null}

              {equipements.length > 0 ? (
                <div className="mt-5 border-t border-[#EEF1F4] pt-4">
                  <h3 className="text-[13px] font-semibold text-[#243950]">{t('etablissement.public.equipements', { defaultValue: 'Équipements et plateaux techniques' })}</h3>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {equipements.map((equipement) => (
                      <li key={equipement} className="flex items-start gap-2 text-[13px] leading-6 text-[#42556C]">
                        <CheckCircle2 className="mt-1 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        {equipement}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap gap-2 border-t border-[#EEF1F4] pt-4">
                {centre.urgences24h ? <span className={`${styles.chip} text-[#9f1c1c]`}>{t('patient.etablissements.urgencies24h')}</span> : null}
                {centre.teleconsultation ? <span className={`${styles.chip} text-[#14735A]`}>{t('patient.etablissements.teleconsultation')}</span> : null}
                {centre.priseRendezVous ? <span className={styles.chip}>{t('patient.fiche.rendezVous', { defaultValue: 'Prise de rendez-vous' })}</span> : null}
                {centre.ambulancesDisponibles ? <span className={styles.chip}>{t('patient.fiche.ambulance', { defaultValue: 'Ambulance' })}</span> : null}
              </div>
            </motion.section>

            <PersonnelActivityFeed
              key={centre.id}
              personnelId={String(centre.id)}
              personnelName={centre.nom}
              personnelRole={typeLabel}
              personnelPhoto={centre.logoUrl ?? null}
              canPublish={false}
              canPublishAsEstablishment={canPublishAsEstablishment}
              mode="etablissement"
            />

            <EstablishmentAnnouncements centreId={centre.id} centreNom={centre.nom} />

            <motion.section id="services" {...reveal} className={styles.card}>
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#EAF0F7] text-[#1E3A5F]">
                  <Clock className="h-[20px] w-[20px]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className={styles.cardTitle}>{t('etablissement.public.servicesHoraires', { defaultValue: 'Services et horaires de disponibilité' })}</h2>
                  <p className={styles.cardIntro}>
                    {t('etablissement.public.servicesHorairesIntro', {
                      defaultValue: 'Les horaires des portes de la structure sont distincts des plages de disponibilité propres à chaque service.',
                    })}
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-5 lg:grid-cols-2">
                <div>
                  <h3 className="flex items-center gap-2 text-[13px] font-semibold text-[#243950]">
                    <Building2 className="h-4 w-4 text-[#7C8A9C]" aria-hidden="true" />
                    {t('etablissement.public.portes', { defaultValue: 'Ouverture et fermeture des portes' })}
                  </h3>
                  {doorHours ? (
                    <div className="mt-2">
                      {WEEKDAYS.map((day, index) => (
                        <div key={day} className={styles.dayRow}>
                          <span className={`${styles.dayLabel} capitalize`}>{dayLabel(index, dateLocale)}</span>
                          <span className={doorHours[day]?.closed ? styles.dayClosed : styles.dayHours}>
                            {scheduleText(doorHours[day], t('etablissement.ficheClosedLabel', { defaultValue: 'Fermé' }))}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className={`${styles.notice} mt-2`}>{centre.horaires || t('etablissement.public.horairesNonRenseignes', { defaultValue: 'Horaires non communiqués.' })}</p>
                  )}
                  {centre.horairesDetails?.holidays?.length ? (
                    <p className="mt-2 text-[12px] leading-5 text-[#6B7C93]">
                      <span className="font-semibold text-[#42556C]">{t('etablissement.ficheHolidays', { defaultValue: 'Jours fériés' })} : </span>
                      {centre.horairesDetails.holidays.join(', ')}
                    </p>
                  ) : null}
                  {centre.horairesDetails?.exceptions?.length ? (
                    <p className="mt-1 text-[12px] leading-5 text-[#6B7C93]">
                      <span className="font-semibold text-[#42556C]">{t('etablissement.ficheExceptions', { defaultValue: 'Exceptions' })} : </span>
                      {centre.horairesDetails.exceptions.join(', ')}
                    </p>
                  ) : null}
                </div>

                <div>
                  <h3 className="flex items-center gap-2 text-[13px] font-semibold text-[#243950]">
                    <Stethoscope className="h-4 w-4 text-[#7C8A9C]" aria-hidden="true" />
                    {t('etablissement.public.parService', { defaultValue: 'Disponibilité par service' })}
                  </h3>
                  {serviceSchedules.length > 0 ? (
                    <div className="mt-1">
                      {serviceSchedules.map((service) => (
                        <details key={service.nom} className={styles.serviceItem}>
                          <summary className={styles.serviceSummary}>
                            <span className="inline-flex min-w-0 items-center gap-2">
                              <CalendarDays className="h-4 w-4 shrink-0 text-[#7C8A9C]" aria-hidden="true" />
                              <span className="truncate">{service.nom}</span>
                            </span>
                            <ChevronDown aria-hidden="true" />
                          </summary>
                          {service.note ? <p className={styles.serviceNote}>{service.note}</p> : null}
                          {service.weekly ? (
                            <div className="pb-2">
                              {WEEKDAYS.map((day, index) => (
                                <div key={day} className={styles.dayRow}>
                                  <span className={`${styles.dayLabel} capitalize`}>{dayLabel(index, dateLocale)}</span>
                                  <span className={service.weekly?.[day]?.closed ? styles.dayClosed : styles.dayHours}>
                                    {scheduleText(service.weekly?.[day], t('etablissement.ficheClosedLabel', { defaultValue: 'Fermé' }))}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className={styles.serviceNote}>{t('etablissement.public.serviceSansHoraires', { defaultValue: 'Plages non détaillées pour ce service.' })}</p>
                          )}
                        </details>
                      ))}
                    </div>
                  ) : services.length > 0 ? (
                    <div className="mt-2">
                      {services.map((service) => (
                        <div key={service} className={styles.dayRow}>
                          <span className={styles.dayLabel}>{service}</span>
                          <span className="text-[11px] text-[#8793A3]">{t('etablissement.public.serviceSansHoraires', { defaultValue: 'Plages non détaillées pour ce service.' })}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className={`${styles.notice} mt-2`}>{t('etablissement.public.aucunService', { defaultValue: 'Aucun service détaillé pour le moment.' })}</p>
                  )}
                </div>
              </div>
            </motion.section>

            <motion.section id="equipe" {...reveal} className={styles.card}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#EAF0F7] text-[#1E3A5F]">
                    <Users className="h-[20px] w-[20px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className={styles.cardTitle}>{t('patient.fiche.team')}</h2>
                    <p className={styles.cardIntro}>{t('etablissement.public.equipeIntro', { defaultValue: 'Médecins affiliés et professionnels publiés, avec accès direct à leur profil.' })}</p>
                  </div>
                </div>
                <Link href={`/personnels?centre=${centre.id}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#D9E0E8] px-3 text-[12px] font-semibold text-[#1E3A5F] transition hover:bg-[#F7F9FB]">
                  {t('patient.fiche.teamSeeAll')}
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              {medecins.length === 0 && personnels.length === 0 ? (
                <p className={`${styles.notice} mt-4`}>{t('patient.fiche.teamEmpty')}</p>
              ) : (
                <div className="mt-4 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  {medecins.map((medecin) => (
                    <TeamRow
                      key={`medecin-${medecin.id}`}
                      href={`/medecins/${medecin.medecinId ?? medecin.id}`}
                      name={`${medecin.prenom ?? ''} ${medecin.nom ?? ''}`.trim()}
                      role={[medecin.specialite, medecin.fonction].filter(Boolean).join(' · ') || t('personnel.annuaire.types.medecin', { defaultValue: 'Médecin' })}
                      icon="doctor"
                      initials=""
                    />
                  ))}
                  {personnels.map((personnel) => (
                    <TeamRow
                      key={`personnel-${personnel.id}`}
                      href={`/personnel/${personnel.id}`}
                      name={personnelFullName(personnel)}
                      role={personnel.fonction || t(`personnel.annuaire.types.${personnel.typePersonnel}`)}
                      photo={personnel.photoProfil}
                      initials={personnelInitials(personnel)}
                    />
                  ))}
                </div>
              )}
            </motion.section>

            <motion.section id="avis" {...reveal} className={`${styles.card} ${styles.reviews}`} aria-labelledby="avis-titre">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="avis-titre" className={styles.cardTitle}>{t('patient.fiche.reviews')}</h2>
                  <p className={styles.cardIntro}>{t('personnel.profil.avisSousTitre')}</p>
                </div>
                {centre.totalAvis ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7E5] px-3 py-1.5 text-[11px] font-semibold text-[#8A5A00]">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                    {(centre.noteMoyenne ?? 0).toFixed(1)} / 5
                  </span>
                ) : null}
              </div>

              {isAuthenticated ? (
                <div className="mt-4">
                  <button type="button" onClick={toggleReviewForm} className={styles.secondaryButton}>
                    <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                    {showReviewForm
                      ? t('patient.fiche.reviewCancel')
                      : myExistingReview
                        ? t('patient.fiche.editReview')
                        : t('patient.fiche.writeReview')}
                  </button>

                  {showReviewForm ? (
                    <div className={`${styles.card} mt-3`}>
                      <p className="text-[12px] font-semibold text-[#243950]">{t('patient.fiche.reviewNote')}</p>
                      <div className="mt-1.5 flex items-center gap-1" role="radiogroup" aria-label={t('patient.fiche.reviewNote')}>
                        {[1, 2, 3, 4, 5].map((note) => (
                          <button key={note} type="button" role="radio" aria-checked={reviewNote === note} onClick={() => setReviewNote(note)} className="p-0.5">
                            <Star className={`h-6 w-6 transition ${note <= reviewNote ? 'fill-amber-400 text-amber-400' : 'text-[#D7DCE3]'}`} aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                      <label htmlFor="avis-etablissement" className="sr-only">{t('patient.fiche.reviewCommentPlaceholder')}</label>
                      <textarea
                        id="avis-etablissement"
                        value={reviewComment}
                        onChange={(event) => setReviewComment(event.target.value)}
                        placeholder={t('patient.fiche.reviewCommentPlaceholder')}
                        rows={3}
                        maxLength={2000}
                        className="mt-2 w-full rounded-lg border border-[#D8DEE6] bg-white p-2.5 text-[13px] text-[#0F2C52] outline-none"
                      />
                      <button type="button" onClick={() => void submitReview()} disabled={submittingReview} className={`${styles.primaryButton} mt-2`}>
                        {submittingReview ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
                        {submittingReview
                          ? (myExistingReview ? t('patient.fiche.reviewSaving') : t('patient.fiche.reviewSubmitting'))
                          : (myExistingReview ? t('patient.fiche.reviewSave') : t('patient.fiche.reviewSubmit'))}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className={styles.notice}>
                  <p>{t('personnel.profil.connectezPourNoter')}</p>
                  <Link href={`/login?from=${encodeURIComponent(`/etablissements/${centreId}#avis`)}`} className={styles.secondaryButton}>
                    {t('personnel.profil.seConnecter')}
                  </Link>
                </div>
              )}

              <div className="mt-5 border-t border-[#EEF1F4] pt-4">
                {avisList.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#DDE2E8] px-5 py-10 text-center">
                    <MessageSquareText className="mx-auto h-6 w-6 text-[#B3BCC8]" aria-hidden="true" />
                    <p className="mt-3 text-[13px] font-semibold text-[#4B5B71]">{t('patient.fiche.reviewsEmpty')}</p>
                  </div>
                ) : (
                  avisList.slice(0, 20).map((avis, index) => (
                    <article key={avis.id} className={`flex min-w-0 items-start gap-3 py-4 ${index > 0 ? 'border-t border-[#EEF1F4]' : 'pt-0'}`}>
                      <ReviewAvatar nom={avis.auteurNom ?? 'P'} photo={avis.auteurPhoto} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <p className="min-w-0 break-words text-[13px] font-semibold text-[#142B44]">{avis.auteurNom ?? t('personnel.profil.patientAnonyme')}</p>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7B889A]">
                            <BadgeCheck className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                            {t('personnel.profil.avisVerifie')}
                          </span>
                          <time dateTime={avis.createdAt} className="ml-auto shrink-0 text-[11px] text-[#98A3B1]">
                            {new Date(avis.createdAt).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', year: 'numeric' })}
                          </time>
                        </div>
                        <div className="mt-1"><Stars note={avis.note} size="h-3.5 w-3.5" /></div>
                        {avis.commentaire ? <p className="mt-2 whitespace-pre-wrap break-words text-[13px] leading-6 text-[#42556C]">{avis.commentaire}</p> : null}
                      </div>
                    </article>
                  ))
                )}
              </div>
            </motion.section>
          </div>

          <aside className="min-w-0 space-y-5">
            <section className={styles.card}>
              <h2 className={styles.cardTitle}>{t('etablissement.public.contact', { defaultValue: 'Contact et accès' })}</h2>
              <ul className="mt-3 space-y-1">
                {centre.telephone ? (
                  <li>
                    <a href={`tel:${centre.telephone}`} onClick={() => trackInteraction(centreId, 'telephone')} className="flex min-h-10 items-center gap-2.5 rounded-lg px-2 text-[12px] font-medium text-[#42556C] transition hover:bg-[#F4F6F8]">
                      <Phone className="h-4 w-4 shrink-0 text-[#7C8A9C]" aria-hidden="true" />
                      {centre.telephone}
                    </a>
                  </li>
                ) : null}
                {centre.email ? (
                  <li>
                    <a href={`mailto:${centre.email}`} onClick={() => trackInteraction(centreId, 'email')} className="flex min-h-10 items-center gap-2.5 rounded-lg px-2 text-[12px] font-medium text-[#42556C] transition hover:bg-[#F4F6F8]">
                      <Mail className="h-4 w-4 shrink-0 text-[#7C8A9C]" aria-hidden="true" />
                      <span className="truncate">{centre.email}</span>
                    </a>
                  </li>
                ) : null}
                {centre.siteWeb ? (
                  <li>
                    <a href={centre.siteWeb} target="_blank" rel="noopener noreferrer" onClick={() => trackInteraction(centreId, 'site_web')} className="flex min-h-10 items-center gap-2.5 rounded-lg px-2 text-[12px] font-medium text-[#42556C] transition hover:bg-[#F4F6F8]">
                      <Globe className="h-4 w-4 shrink-0 text-[#7C8A9C]" aria-hidden="true" />
                      <span className="truncate">{t('patient.etablissements.website')}</span>
                      <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-[#A9B3C0]" aria-hidden="true" />
                    </a>
                  </li>
                ) : null}
              </ul>
              <div className="mt-3 grid gap-2">
                <a href={toGoogleMapsUrl(centre)} target="_blank" rel="noopener noreferrer" onClick={() => trackInteraction(centreId, 'itineraire')} className={styles.primaryButton}>
                  <Navigation className="h-4 w-4" aria-hidden="true" />
                  {t('patient.etablissements.directions')}
                </a>
                <button type="button" onClick={() => void share()} className={styles.secondaryButton}>
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  {t('patient.fiche.share')}
                </button>
              </div>
            </section>

            <section className={styles.card}>
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#EAF0F7] text-[#1E3A5F]">
                  <Clock className="h-[20px] w-[20px]" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[13px] font-semibold text-[#165C48]">{t('etablissement.public.portes', { defaultValue: 'Ouverture et fermeture des portes' })}</h2>
                  <p className="text-[11px] text-[#7B889A]">{t('etablissement.public.portesAide', { defaultValue: 'Accueil de la structure, hors horaires des services.' })}</p>
                </div>
              </div>
              {doorHours ? (
                <div className="mt-3">
                  {WEEKDAYS.map((day, index) => (
                    <div key={day} className={styles.dayRow}>
                      <span className={`${styles.dayLabel} capitalize`}>{dayLabel(index, dateLocale)}</span>
                      <span className={doorHours[day]?.closed ? styles.dayClosed : styles.dayHours}>
                        {scheduleText(doorHours[day], t('etablissement.ficheClosedLabel', { defaultValue: 'Fermé' }))}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-[12px] leading-5 text-[#7B889A]">{centre.horaires || t('etablissement.public.horairesNonRenseignes', { defaultValue: 'Horaires non communiqués.' })}</p>
              )}
            </section>

            <section className="rounded-2xl border border-[#DDE8E2] bg-[#F4FAF7] p-5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-emerald-700">
                  <ShieldCheck className="h-[20px] w-[20px]" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[13px] font-semibold text-[#165C48]">{t('personnel.profil.confianceTitre')}</h2>
                  <p className="text-[11px] text-[#5E8A7C]">{t('personnel.profil.confianceSousTitre')}</p>
                </div>
              </div>
              <ul className="mt-4 space-y-2.5">
                {[
                  t('etablissement.public.confiance1', { defaultValue: 'Informations publiées par la structure' }),
                  t('etablissement.public.confiance2', { defaultValue: 'Avis rattachés à une prise en charge réelle' }),
                  t('etablissement.public.confiance3', { defaultValue: 'Équipe et médecins vérifiés lors de l’affiliation' }),
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2 text-[12px] leading-5 text-[#3C6B5D]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
            </section>

            <section className={styles.card}>
              <h2 className={styles.cardTitle}>{t('personnel.profil.partagerProfil')}</h2>
              <p className="mt-2 text-[11px] leading-5 text-[#7B889A]">{t('personnel.profil.partagerTexte')}</p>
              <button type="button" onClick={() => void copyLink()} className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#F1F4F7] text-[12px] font-semibold text-[#1E3A5F] transition hover:bg-[#E7ECF1]">
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.profil.copierLien')}
              </button>
            </section>
          </aside>
        </div>
      </main>

      <DashboardFooter />
    </div>
  )
}
