'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Building2,
  ClipboardCheck,
  FileCheck,
  HeartPulse,
  Library,
  Lock,
  MapPin,
  MessageSquare,
  ScanLine,
  FlaskConical,
  ShieldAlert,
  Siren,
  Stethoscope,
  User,
  UserCheck,
  Users,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '../api/axios'
import { extractArray } from '../lib/api'
import { imgUrl } from '../lib/config'
import { removeImageBackground } from '../lib/imageBackground'
import type { CarteCentre } from '../lib/carte'
import { emergencyCallHref, EMERGENCY_NUMBER } from '@/config/firstAid'

/**
 * Accueil MediSecours.
 *
 * Composition éditoriale inspirée des produits financiers modernes (hero
 * éditorial, maquette produit, mur de logos, sections courtes), mais
 * encodée dans la charte de la plateforme : palette navy / mint / sable et
 * logo officiel. Toutes les données affichées (établissements, compteurs)
 * sont charges en direct depuis l'API.
 */

const SOLUTION_ITEMS = [
  { key: 'sos', icon: Siren },
  { key: 'carte', icon: MapPin },
  { key: 'premiersSoins', icon: ShieldAlert },
  { key: 'maladies', icon: BookOpen },
  { key: 'medecins', icon: Stethoscope },
  { key: 'messagerie', icon: MessageSquare },
  { key: 'etablissement', icon: Building2 },
  { key: 'personnel', icon: ClipboardCheck },
] as const

const ROLE_ITEMS = [
  { key: 'patient', icon: User, href: '/register' },
  { key: 'medecin', icon: Stethoscope, href: '/register' },
  { key: 'personnel', icon: ClipboardCheck, href: '/personnel' },
  { key: 'etablissement', icon: Building2, href: '/espace-etablissement' },
] as const

const TRUST_ITEMS = [
  { key: 'signatures', icon: FileCheck },
  { key: 'validation', icon: UserCheck },
  { key: 'confidentialite', icon: Lock },
  { key: 'reference', icon: BookOpen },
] as const

const POSTES = [
  { key: 'accueil', icon: Users },
  { key: 'infirmier', icon: Stethoscope },
  { key: 'aideSoignant', icon: Activity },
  { key: 'pharmacien', icon: FileCheck },
  { key: 'ambulancier', icon: Siren },
  { key: 'sageFemme', icon: HeartPulse },
  { key: 'labo', icon: FlaskConical },
  { key: 'radio', icon: ScanLine },
  { key: 'archiviste', icon: Library },
] as const

const PARCOURS = [
  { key: 'accueil', icon: User },
  { key: 'dossier', icon: ClipboardCheck },
  { key: 'consultation', icon: Stethoscope },
  { key: 'soins', icon: BadgeCheck },
  { key: 'pharmacie', icon: FileCheck },
] as const

/**
 * Logo d'établissement déturé : le fond blanc du logo disparaît (traitement
 * d'image côté client). Sans cela, un logo sur fond blanc dessine un
 * rectangle visible au survol — l'effet « noir sur blanc » que le logo
 * officiel d'un établissement ne doit jamais montrer.
 */
function useLogoTransparent(logoUrl: string | null | undefined) {
  // La source détourée est mémorisée par URL : quand le logo change, la
  // nouvelle source est simply ignorée tant que son détourage n'est pas
  // terminé (pas de setState synchrone dans un effet).
  const [detournes, setDetournes] = useState<Record<string, string>>({})

  useEffect(() => {
    let annule = false
    if (!logoUrl) return

    // Seules les images same-origin peuvent être pixelisées (pas de CORS).
    if (!logoUrl.startsWith('/')) return
    if (detournes[logoUrl]) return

    removeImageBackground(logoUrl, { tolerance: 42, maxDimension: 512 })
      .then((dataUri) => {
        if (!annule) setDetournes((actuels) => ({ ...actuels, [logoUrl]: dataUri }))
      })
      .catch(() => undefined)

    return () => {
      annule = true
    }
  }, [logoUrl, detournes])

  return logoUrl ? detournes[logoUrl] ?? null : null
}

function LogoEtablissement({ centre }: { centre: CarteCentre }) {
  const brut = centre.logoUrl ?? null
  const transparent = useLogoTransparent(brut)
  const source = transparent ?? imgUrl(brut) ?? ''

  return (
    <Link
      href={`/carte?centre=${centre.id}`}
      className="ms-logo"
      title={centre.nom}
      aria-label={centre.nom}
    >
      {source ? (
        <img
          src={source}
          alt={centre.nom}
          loading="lazy"
          className={transparent ? 'ms-logo--transparent' : undefined}
        />
      ) : (
        <span className="px-2 text-center font-display text-sm font-bold text-[var(--color-ms-600)]">
          {centre.nom.slice(0, 22)}
        </span>
      )}
    </Link>
  )
}

function subscribeReducedMotion(callback: () => void) {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)')
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function getReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function getServerSnapshotReducedMotion() {
  return false
}

type Slide = {
  title: string
  subtitle: string
  ctaPrimary: string
  ctaSecondary: string
}

const SLIDE_HREFS: Array<[string, string]> = [
  ['/register', '/carte'],
  ['/sos', '/premiers-soins'],
  ['/espace-etablissement', '/centres'],
  ['/premiers-soins', '/maladies'],
]

const SLIDE_BACKGROUNDS = [
  'radial-gradient(ellipse 70% 90% at 85% 10%, rgba(52,211,153,0.28), transparent 55%), linear-gradient(135deg, #0B1A33 0%, #1E3A5F 55%, #12305A 100%)',
  'radial-gradient(ellipse 70% 90% at 85% 10%, rgba(255,255,255,0.18), transparent 55%), linear-gradient(135deg, #5C1720 0%, #8E2B35 55%, #12305A 100%)',
  'radial-gradient(ellipse 70% 90% at 85% 10%, rgba(52,211,153,0.30), transparent 55%), linear-gradient(135deg, #0F2C52 0%, #1E6B58 60%, #12305A 100%)',
  'radial-gradient(ellipse 70% 90% at 85% 10%, rgba(255,255,255,0.20), transparent 55%), linear-gradient(135deg, #12365C 0%, #1E3A5F 55%, #1E6B58 100%)',
]

/**
 * Carrousel héro façon Apple / lecteur vidéo : segments de progression,
 * pause au survol, transition directionnelle et panneau produit en verre.
 */
function HeroCarousel({ slides }: { slides: Slide[] }) {
  const { t } = useTranslation()
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerSnapshotReducedMotion,
  )
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (paused || reducedMotion || slides.length < 2) return
    timerRef.current = setInterval(() => {
      setIndex((current) => (current + 1) % slides.length)
    }, 6000)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [paused, reducedMotion, slides.length])

  const slide = slides[index] ?? slides[0]
  const hrefs = SLIDE_HREFS[index % SLIDE_HREFS.length] ?? SLIDE_HREFS[0]

  return (
    <div
      className="relative overflow-hidden rounded-[2rem] text-white shadow-[0_50px_140px_-50px_rgba(12,26,44,0.9)]"
      style={{ backgroundImage: SLIDE_BACKGROUNDS[index % SLIDE_BACKGROUNDS.length] }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        aria-hidden="true"
        style={{
          backgroundImage:
            'radial-gradient(circle at 16% 15%, rgba(255,255,255,.6) 0, transparent 40%), radial-gradient(circle at 88% 80%, rgba(52,211,153,.45) 0, transparent 42%)',
        }}
      />

      {/* Barre de progression segmentée (lecteur vidéo) */}
      <div className="relative z-10 flex items-center gap-2 px-5 pt-5 sm:px-8" role="tablist" aria-label={t('visitor.landing.hero.badge')}>
        {slides.map((segment, segmentIndex) => (
          <button
            key={segmentIndex}
            type="button"
            role="tab"
            aria-selected={segmentIndex === index}
            aria-label={t('visitor.landing.hero.goTo', { number: segmentIndex + 1 })}
            onClick={() => setIndex(segmentIndex)}
            className="group h-6 flex-1 rounded-full"
          >
            <span className="block h-1 overflow-hidden rounded-full bg-white/25">
              {segmentIndex < index ? (
                <span className="block h-full w-full rounded-full bg-white" />
              ) : segmentIndex === index ? (
                <motion.span
                  key={index}
                  className="block h-full rounded-full bg-white"
                  initial={{ width: '0%' }}
                  animate={{ width: paused || reducedMotion ? '100%' : '100%' }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 6, ease: 'linear' }}
                />
              ) : null}
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPaused((value) => !value)}
          aria-label={paused ? t('visitor.landing.hero.play') : t('visitor.landing.hero.pause')}
          aria-pressed={paused}
          className="ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25"
        >
          <span aria-hidden="true" className="text-[10px] font-black">{paused ? '▶' : '❚❚'}</span>
        </button>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={index}
          initial={{ opacity: 0, x: reducedMotion ? 0 : 28, scale: 0.98 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: reducedMotion ? 0 : -28, scale: 0.98 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 grid items-center gap-10 px-5 pb-16 pt-10 sm:px-10 sm:pb-20 lg:min-h-[430px] lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:px-14"
        >
          <div className="min-w-0">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1.5 text-[11px] font-bold text-white/85 ring-1 ring-white/20 backdrop-blur">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" aria-hidden="true" />
              {t('visitor.landing.hero.badge')} · {index + 1}/{slides.length}
            </p>
            <h2 className="ms-display max-w-2xl text-[2.4rem] leading-[1.04] text-white sm:text-[3.3rem] lg:text-[3.6rem]">
              {slide.title}
            </h2>
            <p className="mt-5 max-w-xl text-[1.05rem] leading-7 text-white/70">{slide.subtitle}</p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href={hrefs[0]} className="ms-btn ms-btn--primary">
                {slide.ctaPrimary}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href={hrefs[1]} className="ms-btn border border-white/25 bg-white/10 text-white backdrop-blur transition hover:bg-white/20">
                {slide.ctaSecondary}
              </Link>
            </div>
          </div>

          {/* Panneau produit : la plateforme en action, en verre poli. */}
          <div className="relative min-w-0 [perspective:1200px]">
            <motion.div
              initial={reducedMotion ? {} : { rotateY: -8, rotateX: 3, y: 12 }}
              animate={{ rotateY: 0, rotateX: 0, y: 0 }}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
              className="relative overflow-hidden rounded-3xl border border-white/25 bg-white/10 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.7)] backdrop-blur-xl"
            >
              <div className="flex items-center gap-2 border-b border-white/15 px-5 py-3">
                <span className="h-2.5 w-2.5 rounded-full bg-white/40" aria-hidden="true" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/40" aria-hidden="true" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/40" aria-hidden="true" />
                <span className="ml-2 text-[11px] font-semibold text-white/50">medisecours.app/dossier</span>
                <span className="ml-auto inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-emerald-200">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" aria-hidden="true" />
                  LIVE
                </span>
              </div>
              <div className="p-5 sm:p-6">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-white/45">
                  {t('visitor.landing.hero.mock.label')}
                </p>
                <p className="mt-2 font-display text-lg font-bold text-white">
                  {t('visitor.landing.hero.mock.title')}
                </p>
                <div className="mt-4 space-y-2.5">
                  {[
                    { k: 'accueil', tone: 'bg-emerald-300' },
                    { k: 'consultation', tone: 'bg-white' },
                    { k: 'soins', tone: 'bg-[#8ECDF0]' },
                    { k: 'pharmacie', tone: 'bg-[#9BE7C5]' },
                  ].map((ligne) => (
                    <div key={ligne.k} className="flex items-center gap-3">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${ligne.tone}`} aria-hidden="true" />
                      <span className="text-sm text-white/75">{t(`visitor.landing.hero.mock.steps.${ligne.k}`)}</span>
                      <span className="ml-auto h-1.5 w-16 overflow-hidden rounded-full bg-white/15">
                        <motion.span
                          className="block h-full rounded-full bg-white/70"
                          initial={{ width: '20%' }}
                          animate={{ width: ['20%', '85%', '55%'] }}
                          transition={reducedMotion ? { duration: 0 } : { duration: 4, repeat: Infinity, ease: 'easeInOut' }}
                        />
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-white/15 pt-4 text-[11px] text-white/55">
                  <span>{t('visitor.landing.hero.mock.signed')}</span>
                  <span className="rounded-md bg-white/15 px-2 py-1 font-semibold text-white/80">{t('visitor.landing.hero.mock.sealed')}</span>
                </div>
              </div>
            </motion.div>

            {/* Pastilles flottantes : profondeur 3D légère. */}
            <motion.span
              aria-hidden="true"
              className="absolute -left-4 top-8 hidden items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg backdrop-blur-xl sm:inline-flex"
              animate={reducedMotion ? {} : { y: [0, -7, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
            >
              <BadgeCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              {t('visitor.landing.hero.point1')}
            </motion.span>
            <motion.span
              aria-hidden="true"
              className="absolute -right-3 bottom-8 hidden items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg backdrop-blur-xl sm:inline-flex"
              animate={reducedMotion ? {} : { y: [0, 7, 0] }}
              transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
            >
              <Lock className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              {t('visitor.landing.hero.point2')}
            </motion.span>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Preuves compactes sous le héro (identiques sur toutes les slides). */}
      <div className="relative z-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/12 px-5 py-4 text-sm text-white/65 sm:px-10 lg:px-14">
        <span className="inline-flex items-center gap-1.5">
          <BadgeCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          {t('visitor.landing.hero.point1')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Lock className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          {t('visitor.landing.hero.point2')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          {t('visitor.landing.hero.point3')}
        </span>
        <Link href="/personnels" className="ml-auto inline-flex items-center gap-1.5 text-sm font-bold text-emerald-200 transition hover:text-white">
          {t('visitor.landing.postes.voirEspace')}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  )
}


export default function LandingPage() {
  const { t } = useTranslation()
  const [centres, setCentres] = useState<CarteCentre[]>([])
  const [chargement, setChargement] = useState(true)
  const [compteurs, setCompteurs] = useState({ etablissements: 0, professionnels: 0, medecins: 0 })

  useEffect(() => {
    let annule = false
    api
      .get('/api/carte/etablissements', { params: { limit: 12 } })
      .then((response) => {
        if (annule) return
        const items = extractArray(response.data) as CarteCentre[]
        setCentres(items.filter((centre) => centre.logoUrl || centre.nom))
      })
      .catch(() => undefined)
      .finally(() => {
        if (!annule) setChargement(false)
      })
    return () => {
      annule = true
    }
  }, [])

  // Compteurs live du réseau : établissements, professionnels et médecins.
  // Best-effort : en cas d'échec, les compteurs restent à 0 et la section
  // affiche simplement les tirets — jamais de faux chiffre.
  useEffect(() => {
    let annule = false
    async function chargerCompteurs() {
      const [etablissements, professionnels, medecins] = await Promise.allSettled([
        api.get('/api/carte/etablissements', { params: { limit: 100 } }),
        api.get('/api/personnels-publics', { params: { limit: 1 } }),
        api.get('/api/medecins-publics', { params: { limit: 1 } }),
      ])
      if (annule) return
      const total = (result: PromiseSettledResult<any>, fallback: number) => {
        if (result.status !== 'fulfilled') return fallback
        const d = result.value.data
        const value = d?.total ?? d?.totalItems ?? extractArray(d)?.length
        return typeof value === 'number' && Number.isFinite(value) ? value : fallback
      }
      setCompteurs({
        etablissements: total(etablissements, 0),
        professionnels: total(professionnels, 0),
        medecins: total(medecins, 0),
      })
    }
    void chargerCompteurs()
    const interval = setInterval(() => void chargerCompteurs(), 60000)
    return () => {
      annule = true
      clearInterval(interval)
    }
  }, [])

  const partenaires = useMemo(() => centres.slice(0, 12), [centres])

  const slides = useMemo<Slide[]>(() => {
    const raw = t('visitor.landing.hero.slides', { returnObjects: true }) as unknown
    if (Array.isArray(raw) && raw.length > 0) {
      return raw
        .map((entry) => {
          if (entry && typeof entry === 'object') {
            const item = entry as Record<string, unknown>
            return {
              title: String(item.title ?? ''),
              subtitle: String(item.subtitle ?? ''),
              ctaPrimary: String(item.ctaPrimary ?? ''),
              ctaSecondary: String(item.ctaSecondary ?? ''),
            }
          }
          return null
        })
        .filter((item): item is Slide => Boolean(item && item.title))
    }
    return [
      {
        title: t('visitor.landing.hero.title'),
        subtitle: t('visitor.landing.hero.subtitle'),
        ctaPrimary: t('visitor.landing.hero.primaryCta'),
        ctaSecondary: t('visitor.landing.hero.secondaryCta'),
      },
    ]
  }, [t])

  return (
    <div className="ms-page">
      <h1 className="sr-only">{t('visitor.landing.ariaLabel')}</h1>

      {/* ═══ Hero : carrousel produit (style lecteur vidéo) ═════════════ */}
      <section className="ms-mesh relative overflow-hidden">
        <div className="mx-auto w-full max-w-6xl px-4 pb-14 pt-8 sm:px-6 sm:pt-12">
          <HeroCarousel slides={slides} />
        </div>
      </section>

      {/* ═══ Urgence ════════════════════════════════════════════════════ */}
      <section className="bg-[var(--color-urgence-500)] text-white">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <p className="flex items-center gap-2.5 text-sm font-bold">
            <Siren className="h-5 w-5" aria-hidden="true" />
            {t('visitor.landing.emergency.title')}
          </p>
          <a
            href={emergencyCallHref()}
            className="inline-flex min-h-10 items-center gap-2 rounded-md bg-white px-4 text-sm font-bold text-[var(--color-urgence-600)] transition hover:bg-white/90"
          >
            {EMERGENCY_NUMBER}
          </a>
        </div>
      </section>

      {/* ═══ Le réseau en direct (compteurs live API) ═══════════════════ */}
      <section className="bg-[var(--color-sable)] py-16" id="reseau">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-sm font-bold text-[var(--color-ms-500)]">{t('visitor.landing.liveStats.eyebrow')}</p>
              <h2 className="ms-display mt-3 text-3xl sm:text-4xl">{t('visitor.landing.liveStats.titre')}</h2>
              <p className="ms-lede mt-4">{t('visitor.landing.liveStats.sousTitre')}</p>
            </div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 text-[11px] font-bold text-[var(--color-mint-600)]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--color-mint-500)]" aria-hidden="true" />
              {t('visitor.landing.liveStats.misAJour')}
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              { icon: Building2, valeur: compteurs.etablissements, label: t('visitor.landing.liveStats.etablissements') },
              { icon: Users, valeur: compteurs.professionnels, label: t('visitor.landing.liveStats.professionnels') },
              { icon: Stethoscope, valeur: compteurs.medecins, label: t('visitor.landing.liveStats.medecins') },
            ].map((stat) => (
              <div key={stat.label} className="ms-card p-6">
                <span className="grid h-11 w-11 place-items-center rounded-[var(--radius-ms-md)] bg-[var(--color-ms-100)] text-[var(--color-ms-600)]">
                  <stat.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-4 font-display text-4xl font-extrabold tabular-nums tracking-[-0.02em] text-[var(--color-ms-800)]">
                  {stat.valeur > 0 ? stat.valeur.toLocaleString('fr-FR') : '—'}
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--color-ms-500)]">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ Les 4 postes ═══════════════════════════════════════════════ */}
      <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6" id="postes">
        <p className="text-sm font-bold text-[var(--color-ms-500)]">{t('visitor.landing.roles.eyebrow')}</p>
        <h2 className="ms-display mt-3 max-w-2xl text-3xl sm:text-4xl">{t('visitor.landing.roles.title')}</h2>
        <p className="ms-lede mt-4 max-w-2xl">{t('visitor.landing.roles.subtitle')}</p>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ROLE_ITEMS.map((role) => (
            <Link key={role.key} href={role.href} className="ms-card ms-card--hover group p-6">
              <span className="grid h-11 w-11 place-items-center rounded-[var(--radius-ms-md)] bg-[var(--color-ms-100)] text-[var(--color-ms-600)] transition group-hover:bg-[var(--color-ms-500)] group-hover:text-white">
                <role.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-[var(--color-ms-800)]">
                {t(`visitor.landing.roles.items.${role.key}.title`)}
              </h3>
              <p className="mt-2 text-sm leading-6 text-[var(--color-ms-500)]">
                {t(`visitor.landing.roles.items.${role.key}.description`)}
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--color-ms-600)]">
                {t('visitor.landing.roles.discover')}
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ═══ Les 9 postes ══════════════════════════════════════════════ */}
      <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6" id="postes-pro">
        <p className="text-sm font-bold text-[var(--color-ms-500)]">{t('visitor.landing.postes.eyebrow')}</p>
        <h2 className="ms-display mt-3 max-w-2xl text-3xl sm:text-4xl">{t('visitor.landing.postes.titre')}</h2>
        <p className="ms-lede mt-4 max-w-2xl">{t('visitor.landing.postes.sousTitre')}</p>

        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {POSTES.map((poste) => (
            <Link key={poste.key} href="/personnels" className="ms-card ms-card--hover group flex items-center gap-3.5 p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-ms-md)] bg-[var(--color-ms-100)] text-[var(--color-ms-600)] transition group-hover:bg-[var(--color-ms-500)] group-hover:text-white">
                <poste.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-sm font-bold text-[var(--color-ms-800)]">
                  {t(`visitor.landing.postes.${poste.key}`)}
                </span>
                <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-[var(--color-ms-600)]">
                  {t('visitor.landing.postes.voirEspace')}
                  <ArrowRight className="h-3 w-3 transition group-hover:translate-x-1" aria-hidden="true" />
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* ═══ Une chaîne, pas des silos ═════════════════════════════════ */}
      <section className="bg-[var(--color-sable)] py-20" id="parcours">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <h2 className="ms-display max-w-2xl text-3xl sm:text-4xl">{t('visitor.landing.journey.title')}</h2>
          <p className="ms-lede mt-4 max-w-2xl">{t('visitor.landing.journey.subtitle')}</p>

          <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
            {PARCOURS.map((etape, index) => (
              <li key={etape.key} className="relative">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--color-ms-500)] text-xs font-black text-white">
                  {index + 1}
                </span>
                <h3 className="mt-4 font-display text-base font-bold text-[var(--color-ms-800)]">
                  {t(`visitor.landing.journey.steps.${etape.key}.title`)}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-[var(--color-ms-500)]">
                  {t(`visitor.landing.journey.steps.${etape.key}.description`)}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ═══ Établissements qui nous font confiance ═════════════════════ */}
      <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6" id="confiance">
        <h2 className="ms-display max-w-2xl text-3xl sm:text-4xl">{t('visitor.landing.partners.title')}</h2>
        <p className="ms-lede mt-4 max-w-2xl">{t('visitor.landing.partners.subtitle')}</p>

        {chargement ? (
          <div className="ms-logo-wall mt-10">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="ms-logo animate-pulse bg-[var(--color-ms-100)]" />
            ))}
          </div>
        ) : partenaires.length === 0 ? (
          <p className="mt-10 rounded-xl border border-dashed border-[var(--color-ms-200)] p-8 text-center text-sm text-[var(--color-ms-500)]">
            {t('visitor.landing.partners.empty')}
          </p>
        ) : (
          <div className="ms-logo-wall mt-10">
            {partenaires.map((centre) => (
              <LogoEtablissement key={centre.id} centre={centre} />
            ))}
          </div>
        )}

        <Link
          href="/centres"
          className="ms-btn ms-btn--ghost mt-8"
        >
          {t('visitor.landing.partners.seeAll')}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      {/* ═══ La solution en détail ═════════════════════════════════════ */}
      <section className="bg-[var(--color-ms-900)] py-20 text-white">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <h2 className="ms-display max-w-2xl text-3xl sm:text-4xl !text-white">
            {t('visitor.landing.solution.title')}
          </h2>
          <p className="ms-lede mt-4 max-w-2xl !text-white/60">{t('visitor.landing.solution.subtitle')}</p>

          <div className="mt-12 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {SOLUTION_ITEMS.map((item) => (
              <div key={item.key}>
                <item.icon className="h-6 w-6 text-[var(--color-mint-400)]" aria-hidden="true" />
                <h3 className="mt-3 font-display text-base font-bold">
                  {t(`visitor.landing.solution.items.${item.key}.title`)}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-white/60">
                  {t(`visitor.landing.solution.items.${item.key}.description`)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ Confiance / preuves ════════════════════════════════════════ */}
      <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <h2 className="ms-display text-3xl sm:text-4xl">{t('visitor.landing.trust.title')}</h2>
            <p className="ms-lede mt-4">{t('visitor.landing.trust.subtitle')}</p>
            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              {TRUST_ITEMS.map((item) => (
                <div key={item.key} className="flex gap-3">
                  <item.icon className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-mint-600)]" aria-hidden="true" />
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--color-ms-800)]">
                      {t(`visitor.landing.trust.items.${item.key}.title`)}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-[var(--color-ms-500)]">
                      {t(`visitor.landing.trust.items.${item.key}.description`)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="ms-card overflow-hidden">
            <Image
              src="/images/landing/soins-kangourou.jpg"
              alt={t('visitor.landing.trust.imageAlt')}
              width={1200}
              height={800}
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* ═══ Clôture ════════════════════════════════════════════════════ */}
      <section className="ms-mesh ms-mesh--dark bg-[var(--color-ms-900)] py-20 text-white">
        <div className="mx-auto w-full max-w-3xl px-4 text-center sm:px-6">
          <h2 className="ms-display text-3xl sm:text-4xl !text-white">{t('visitor.landing.closing.title')}</h2>
          <p className="ms-lede mx-auto mt-4 max-w-2xl !text-white/65">
            {t('visitor.landing.closing.subtitle')}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/register" className="ms-btn ms-btn--primary">
              {t('visitor.landing.closing.primaryCta')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/espace-etablissement"
              className="ms-btn border border-white/20 bg-white/5 text-white hover:bg-white/10"
            >
              {t('visitor.landing.closing.secondaryCta')}
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
