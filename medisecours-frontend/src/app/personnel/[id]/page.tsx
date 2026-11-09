'use client'

import { use, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import useSWR from 'swr'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Languages,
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
import BrandLogo from '@/components/layout/BrandLogo'
import DashboardFooter from '@/components/layout/DashboardFooter'
import { ReviewAvatar } from '@/components/carte/ReviewMedia'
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
  const { locale, setLocale } = useLocale()
  const reducedMotion = useReducedMotion()
  const toast = useToast()
  const { user, isAuthenticated } = useAuth()
  const dateLocale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const [note, setNote] = useState(0)
  const [hoveredNote, setHoveredNote] = useState(0)
  const [commentaire, setCommentaire] = useState('')
  const [sending, setSending] = useState(false)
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
      // Partage annulé par l'utilisateur.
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
      setHoveredNote(0)
      setCommentaire('')
      await mutate()
      toast.success(t('personnel.profil.avisPublie'))
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.response?.data?.error || t('personnel.profil.avisEchec'))
    } finally {
      setSending(false)
    }
  }

  if (isLoading) return <ProfileSkeleton />

  if (error || !data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F3F0E8] px-4 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-[#1E3A5F] shadow-sm">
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
  const role = data.fonction || t(`personnel.annuaire.types.${data.typePersonnel}`)
  const typeEtablissement = data.etablissement?.type
  const etablissementType = typeEtablissement
    ? i18n.exists(`visitor.carte.type.${typeEtablissement.toLowerCase()}`)
      ? t(`visitor.carte.type.${typeEtablissement.toLowerCase()}`)
      : typeEtablissement.replaceAll('_', ' ')
    : null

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
    <div className="min-h-dvh bg-[#F3F0E8] text-[#142B44]">
      <header className="sticky top-0 z-40 border-b border-[#E2DDD1] bg-[#FBFAF6]/92 backdrop-blur-xl">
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
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1E3A5F] px-3.5 text-xs font-semibold text-white transition hover:bg-[#142B44]"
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
          className="mt-3 overflow-hidden rounded-2xl border border-[#E1DCD0] bg-white shadow-[0_20px_60px_-46px_rgba(15,35,58,0.55)]"
        >
          <div className="relative h-52 overflow-hidden bg-[#0B1A33] sm:h-64 lg:h-72">
            {cover ? (
              <Image src={cover} alt="" fill unoptimized sizes="100vw" priority className="object-cover" />
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  backgroundImage:
                    'linear-gradient(118deg, #0B1A33 0%, #173A5C 52%, #1C6A57 100%)',
                }}
              >
                <div
                  className="absolute inset-0 opacity-[0.14]"
                  style={{
                    backgroundImage:
                      'linear-gradient(rgba(255,255,255,.65) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.65) 1px, transparent 1px)',
                    backgroundSize: '48px 48px',
                  }}
                />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#07152A]/55 via-[#07152A]/10 to-transparent" aria-hidden="true" />
            {data.estEnLigne ? (
              <span className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
                {t('personnel.annuaire.enLigne')}
              </span>
            ) : null}
            <div className="absolute bottom-4 left-4 flex items-center gap-2 rounded-full bg-[#0B1A33]/55 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md sm:left-6">
              <Stethoscope className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              {t(`personnel.annuaire.types.${data.typePersonnel}`)}
            </div>
          </div>

          <div className="relative px-4 pb-5 sm:px-6 sm:pb-6 lg:px-8">
            <div className="-mt-14 flex flex-col gap-4 sm:-mt-16 sm:flex-row sm:items-end sm:justify-between lg:-mt-20">
              <div className="flex min-w-0 items-end gap-4">
                <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-[1.35rem] border-[5px] border-white bg-[#E7F7F0] text-2xl font-bold text-[#14735A] shadow-[0_14px_40px_-18px_rgba(10,30,50,0.55)] sm:h-36 sm:w-36">
                  {photo ? (
                    <Image src={photo} alt={fullName} fill unoptimized sizes="144px" priority className="object-cover" onError={onPhotoError} />
                  ) : (
                    <span className="grid h-full w-full place-items-center">{initiales}</span>
                  )}
                </div>

                <div className="min-w-0 pb-1">
                  <p className="text-[13px] font-semibold text-[#14735A]">{role}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h1 className="break-words font-display text-[2rem] font-bold leading-[1.08] tracking-[-0.035em] text-[#0F2C52] sm:text-[2.5rem]">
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
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:pb-1">
                {data.etablissement ? (
                  <Link
                    href={`/carte?centre=${data.etablissement.id}`}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#1E3A5F] px-4 text-[13px] font-semibold text-white transition hover:bg-[#142B44]"
                  >
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.profil.voirEtablissement')}
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => void partager()}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#D6D0C3] bg-white px-4 text-[13px] font-semibold text-[#1E3A5F] transition hover:border-[#B9C3D0] hover:bg-[#FBFCFD]"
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
            { href: '#avis', label: t('personnel.profil.avisNav') },
            { href: '#activite', label: t('personnel.profil.activiteTitre') },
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

            <motion.section
              id="avis"
              {...reveal}
              className="scroll-mt-36 rounded-2xl border border-[#E1DCD0] bg-white p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0F2C52]">{t('personnel.profil.avisNav')}</h2>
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

              {isPatient ? (
                <form onSubmit={submitAvis} className="mt-6 rounded-xl border border-[#E3E8EE] bg-[#F8FAFC] p-4">
                  <div className="flex items-center gap-2.5">
                    <MessageSquareText className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                    <p className="text-[13px] font-semibold text-[#243950]">{t('personnel.profil.noterTitre')}</p>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-5 text-[#7B889A]">{t('personnel.profil.noterAide')}</p>
                  <div className="mt-3 flex items-center gap-1" role="radiogroup" aria-label={t('personnel.profil.noterTitre')}>
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={note === value}
                        aria-label={t('personnel.profil.noteAria', { note: value })}
                        onClick={() => setNote(value)}
                        onMouseEnter={() => setHoveredNote(value)}
                        onMouseLeave={() => setHoveredNote(0)}
                        className="rounded-md p-0.5 transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F]/30"
                      >
                        <Star
                          className={`h-6 w-6 ${
                            value <= (hoveredNote || note)
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-[#D4DAE2]'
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
                    className="mt-3 w-full resize-y rounded-lg border border-[#DDE3EA] bg-white p-3 text-[13px] leading-6 text-[#142B44] outline-none transition placeholder:text-[#A2ACB8] focus:border-[#1E3A5F] focus:ring-4 focus:ring-[#1E3A5F]/8"
                  />
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-[10px] text-[#98A3B1]">{t('personnel.profil.avisRegle')}</p>
                    <button
                      type="submit"
                      disabled={sending}
                      className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[#1E3A5F] px-4 text-xs font-semibold text-white transition hover:bg-[#142B44] disabled:opacity-60"
                    >
                      {sending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />}
                      {sending ? t('personnel.profil.envoi') : t('personnel.profil.publier')}
                    </button>
                  </div>
                </form>
              ) : !isAuthenticated ? (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3E8EE] bg-[#F8FAFC] px-4 py-3">
                  <p className="flex items-center gap-2 text-[12px] text-[#5D6C80]">
                    <UserRound className="h-4 w-4" aria-hidden="true" />
                    {t('personnel.profil.connectezPourNoter')}
                  </p>
                  <Link href="/login" className="text-xs font-semibold text-[#1E3A5F] hover:underline">
                    {t('personnel.profil.seConnecter')}
                  </Link>
                </div>
              ) : (
                <p className="mt-6 flex items-center gap-2 rounded-xl border border-[#E3E8EE] bg-[#F8FAFC] px-4 py-3 text-[12px] text-[#5D6C80]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {t('personnel.profil.reservePatients')}
                </p>
              )}
            </motion.section>

            <motion.section
              id="activite"
              {...reveal}
              className="scroll-mt-36 rounded-2xl border border-[#E1DCD0] bg-white p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0F2C52]">{t('personnel.profil.activiteTitre')}</h2>
                  <p className="mt-1 text-[11px] text-[#8793A3]">{t('personnel.profil.activiteSousTitre')}</p>
                </div>
                {avis.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('personnel.profil.activiteFiltreLabel')}>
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

              <div className="mt-5">
                {avisFiltres.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#DDE2E8] px-5 py-10 text-center">
                    <MessageSquareText className="mx-auto h-6 w-6 text-[#B3BCC8]" aria-hidden="true" />
                    <p className="mt-3 text-[13px] font-semibold text-[#4B5B71]">
                      {avis.length === 0 ? t('personnel.profil.aucunAvis') : t('personnel.profil.activiteFiltreVide')}
                    </p>
                    <p className="mx-auto mt-1 max-w-sm text-[11px] leading-5 text-[#8793A3]">
                      {t('personnel.profil.activiteVide')}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-0">
                    {avisFiltres.map((item, index) => (
                      <article
                        key={item.id}
                        className={`flex gap-3 py-4 ${index > 0 ? 'border-t border-[#EEF1F4]' : 'pt-0'}`}
                      >
                        <ReviewAvatar nom={item.auteurNom ?? 'P'} photo={item.auteurPhoto} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <p className="text-[13px] font-semibold text-[#142B44]">
                              {item.auteurNom ?? t('personnel.profil.patientAnonyme')}
                            </p>
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#7B889A]">
                              <BadgeCheck className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                              {t('personnel.profil.avisVerifie')}
                            </span>
                            <time dateTime={item.createdAt} className="ml-auto text-[10px] text-[#98A3B1]">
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
                            <p className="mt-2 text-[13px] leading-6 text-[#42556C]">{item.commentaire}</p>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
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

            <section className="rounded-2xl border border-[#DDE8E2] bg-[#F4FAF7] p-5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white text-emerald-700 shadow-sm">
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
