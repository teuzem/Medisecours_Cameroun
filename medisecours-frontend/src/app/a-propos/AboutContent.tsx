'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, MapPin, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import Modal from '@/components/ui/Modal'
import PartnerSection from '@/components/landing/PartnerSection'
import SocialIcon from '@/components/brand/SocialIcons'
import api from '@/api/axios'
import { resolveImgPath } from '@/lib/config'
import { SOCIAL_NETWORKS, resolveTeamPhoto, type TeamMember } from '@/lib/team'

type Translation = (key: string, options?: Record<string, unknown>) => unknown
type Facility = { id: number; nom: string; ville?: string | null; type?: string | null; logoUrl?: string | null }
type Counts = { centres: number | null; medecins: number | null; personnels: number | null }
type TextBlock = { title: string; text: string }

const VIDEO_ID = 'BRuR7UQKBTg'
const VIDEO_URL = `https://youtu.be/${VIDEO_ID}?si=cZlJSMwYV2MKgPRy`

const FALLBACK_FOUNDERS: Array<Pick<TeamMember, 'fullName' | 'role' | 'socialLinks'>> = [
  { fullName: 'NGOUMTSOP TEUZEM YEIAYEL', role: 'Cofondateur', socialLinks: { website: 'https://yeiayel.batirlepays.com' } },
  { fullName: 'KAMSU TCHACHIM Brenda', role: 'Cofondatrice', socialLinks: { website: 'https://brenda.batirlepays.com' } },
  { fullName: 'NGABA Rostand', role: 'Cofondateur', socialLinks: {} },
]

function objects(raw: unknown): TextBlock[] {
  return (Array.isArray(raw) ? raw : []).filter(
    (item): item is TextBlock => typeof item === 'object' && item !== null && typeof (item as TextBlock).title === 'string',
  )
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('')
}

/** Bouton feuille blanche : même grammaire que les actions de la charte, sans composant ad hoc. */
function ActionLink({ href, children, primary = false }: { href: string; children: React.ReactNode; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-[46px] items-center justify-center px-6 text-[14px] font-bold transition ${
        primary
          ? 'bg-[#0056D2] text-white hover:bg-[#0046AC]'
          : 'border border-[#0056D2] bg-white text-[#0056D2] hover:bg-[#F0F6FF]'
      }`}
    >
      {children}
    </Link>
  )
}

function FounderRow({ member, t, index }: { member: Pick<TeamMember, 'fullName' | 'role' | 'photo' | 'photoPosition' | 'bio' | 'socialLinks' | 'isFounder'>; t: Translation; index: number }) {
  const [broken, setBroken] = useState(false)
  const photo = !broken ? resolveTeamPhoto(member.photo) : null
  const links = Object.entries(member.socialLinks ?? {}).filter(([, url]) => typeof url === 'string' && url !== '')

  return (
    <article className="grid gap-6 border-t border-[#D8DFE9] pt-8 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-8 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-14">
      <div className={`aspect-[4/5] w-full max-w-[300px] overflow-hidden bg-[#E7EBF1] sm:max-w-none ${index % 2 === 1 ? 'sm:order-2' : ''}`}>
        {photo ? (
          <img
            src={photo}
            alt={member.fullName}
            loading="lazy"
            onError={() => setBroken(true)}
            className="h-full w-full object-cover"
            style={{ objectPosition: member.photoPosition || 'center' }}
          />
        ) : (
          <div className="grid h-full w-full place-items-center font-display text-5xl font-bold text-[#1A3958]/25">
            {initials(member.fullName)}
          </div>
        )}
      </div>
      <div className={`flex flex-col justify-center ${index % 2 === 1 ? 'sm:order-1' : ''}`}>
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#1E7A93]">
          {member.isFounder ? t('visitor.apropos.founderBadge') as string : t('visitor.apropos.teamMemberLabel') as string}
        </p>
        <h3 className="mt-3 break-words font-display text-[clamp(1.4rem,3.2vw,2rem)] font-semibold leading-tight tracking-[-0.03em] text-[#102237]">
          {member.fullName}
        </h3>
        <p className="mt-2 text-[15px] font-semibold text-[#35506B]">{member.role}</p>
        {member.bio ? <p className="mt-4 max-w-[68ch] text-[15px] leading-7 text-[#35506B]">{member.bio}</p> : null}
        {links.length > 0 ? (
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-3">
            {links.map(([network, url]) => (
              <li key={network}>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  title={network}
                  aria-label={`${member.fullName} — ${network}`}
                  className="inline-flex min-h-10 items-center gap-2 text-[13px] font-semibold text-[#0056D2] underline decoration-[#0056D2]/35 underline-offset-4 transition hover:text-[#102237]"
                >
                  <SocialIcon network={SOCIAL_NETWORKS.includes(network as (typeof SOCIAL_NETWORKS)[number]) ? network as (typeof SOCIAL_NETWORKS)[number] : 'website'} className="h-4 w-4" />
                  {network === 'website' ? t('visitor.apropos.websiteLabel') as string : network}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  )
}

function FacilityShowcase({ facility, prevLabel, nextLabel, mapLabel }: { facility: Facility; prevLabel: string; nextLabel: string; mapLabel: string }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      className="grid items-center gap-7 border border-[#E3E8EE] bg-white p-6 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] sm:gap-10 sm:p-10 lg:p-14"
    >
      <Link href={`/carte?centre=${facility.id}`} className="grid h-[240px] w-full place-items-center bg-white sm:h-[320px] lg:h-[380px]">
        {facility.logoUrl ? (
          <img src={resolveImgPath(facility.logoUrl)} alt={facility.nom} loading="lazy" className="max-h-[85%] max-w-[85%] object-contain" />
        ) : (
          <span className="font-display text-3xl font-semibold text-[#1A3958]/30">{facility.nom}</span>
        )}
      </Link>
      <div className="text-center sm:text-left">
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#1E7A93]">{facility.type || ''}</p>
        <h3 className="mt-3 break-words font-display text-[clamp(1.5rem,3.4vw,2.4rem)] font-semibold leading-tight tracking-[-0.03em] text-[#102237]">{facility.nom}</h3>
        {facility.ville ? (
          <p className="mt-2 inline-flex items-center gap-2 text-[15px] font-semibold text-[#35506B]"><MapPin className="h-4 w-4" aria-hidden="true" />{facility.ville}</p>
        ) : null}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
          <ActionLink href={`/carte?centre=${facility.id}`} primary>{mapLabel}<ArrowRight className="h-4 w-4" aria-hidden="true" /></ActionLink>
        </div>
        <p className="mt-6 text-[12px] text-[#6B8199]">{prevLabel} · {nextLabel}</p>
      </div>
    </motion.div>
  )
}

export default function AboutContent() {
  const { t } = useTranslation()
  const [videoOpen, setVideoOpen] = useState(false)
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [team, setTeam] = useState<TeamMember[]>([])
  const [counts, setCounts] = useState<Counts>({ centres: null, medecins: null, personnels: null })
  const [facilityIndex, setFacilityIndex] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const [partenaires, medecins, personnels, equipe] = await Promise.allSettled([
        api.get('/api/public/partenaires', { timeout: 20_000 }),
        api.get('/api/medecins-publics', { params: { limit: 1 }, timeout: 20_000 }),
        api.get('/api/personnels-publics', { params: { limit: 1 }, timeout: 20_000 }),
        api.get('/api/public/team-members', { timeout: 20_000 }),
      ])
      if (cancelled) return
      setFacilities(partenaires.status === 'fulfilled' && Array.isArray(partenaires.value.data?.partenaires) ? partenaires.value.data.partenaires : [])
      setTeam(equipe.status === 'fulfilled' && Array.isArray(equipe.value.data?.items) ? equipe.value.data.items : [])
      setCounts({
        centres: partenaires.status === 'fulfilled' && typeof partenaires.value.data?.total === 'number' ? partenaires.value.data.total : null,
        medecins: medecins.status === 'fulfilled' && typeof medecins.value.data?.['hydra:totalItems'] === 'number' ? medecins.value.data['hydra:totalItems'] : null,
        personnels: personnels.status === 'fulfilled' && typeof personnels.value.data?.total === 'number' ? personnels.value.data.total : null,
      })
    }
    void load()
    const interval = window.setInterval(() => { void load() }, 60_000)
    return () => { cancelled = true; window.clearInterval(interval) }
  }, [])

  const members = useMemo(() => {
    if (team.length === 0) {
      return FALLBACK_FOUNDERS.map((founder, index) => ({ ...founder, id: -(index + 1), photo: null, photoPosition: 'center' as const, bio: null, displayOrder: index, isFounder: true, active: true }))
    }
    return [...team].sort((a, b) => Number(b.isFounder) - Number(a.isFounder) || a.displayOrder - b.displayOrder)
  }, [team])

  const beliefs = objects(t('visitor.apropos.believe', { returnObjects: true }))
  const usages = objects(t('visitor.apropos.usages', { returnObjects: true }))
  const moveFacility = (direction: number) => {
    if (facilities.length === 0) return
    setFacilityIndex((current) => (current + direction + facilities.length) % facilities.length)
  }
  const fmt = (value: number | null) => (value === null ? '—' : new Intl.NumberFormat('fr-FR').format(value))

  const moreLinks = [
    { href: '/guide-utilisation', label: t('visitor.footer.guide') },
    { href: '/faq', label: t('visitor.footer.faqItem') },
    { href: '#equipe', label: t('visitor.footer.teamItem') },
    { href: '/contact', label: t('visitor.search.pageContact') },
    { href: '/carte', label: t('visitor.footer.carteItem') },
    { href: '/sos', label: t('visitor.footer.sosItem') },
  ]

  return (
    <div className="ms-page">
      {/* 1 — Hero scindé, repris de la page À propos de Coursera */}
      <section className="grid grid-cols-1 bg-[#EEF2FA] dark:bg-[#0d1b2a] lg:grid-cols-2" aria-label={t('visitor.apropos.title') as string}>
        <div className="flex flex-col justify-center px-5 py-12 sm:px-8 sm:py-16 lg:px-12 xl:px-20">
          <p className="max-w-[62ch] text-[14px] font-semibold leading-7 text-[#35506B] dark:text-white/75">
            {t('visitor.apropos.intro')}
          </p>
          <h1 className="ms-display mt-6 max-w-[24ch] text-balance text-[clamp(2rem,4.4vw,3.5rem)] font-bold leading-[1.06] tracking-[-0.035em] text-[#102237] dark:text-white">
            {t('visitor.apropos.heroBelief')}
          </h1>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <ActionLink href="/register" primary>{t('visitor.apropos.ctaRegister')}</ActionLink>
            <ActionLink href="/contact">{t('visitor.apropos.ctaContact')}</ActionLink>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setVideoOpen(true)}
          aria-label={t('visitor.apropos.openVideo') as string}
          className="group relative block h-[280px] w-full overflow-hidden bg-[#0B1A33] sm:h-[420px] lg:h-full lg:min-h-[520px]"
        >
          <img
            src={`https://img.youtube.com/vi/${VIDEO_ID}/maxresdefault.jpg`}
            alt=""
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
          <span className="absolute inset-0 grid place-items-center bg-[#0B1A33]/25" aria-hidden="true">
            <span className="grid h-[76px] w-[76px] place-items-center rounded-full border-[3px] border-white bg-black/25 transition group-hover:scale-105 sm:h-[92px] sm:w-[92px]">
              <Play className="ml-1 h-8 w-8 fill-white text-white sm:h-10 sm:w-10" />
            </span>
          </span>
          <span className="absolute bottom-4 left-5 right-5 text-left text-[13px] font-semibold text-white drop-shadow-md sm:bottom-6 sm:left-8">
            {t('visitor.apropos.videoCaption')}
          </span>
        </button>
      </section>

      {/* 2 — Mur des établissements partenaires (composant existant, données live) */}
      <PartnerSection />

      {/* 3 — Nous croyons : bandeau d'instructions navy, pas de cartes */}
      <section className="bg-[#0F2C52] text-white">
        <div className="mx-auto w-full max-w-[1240px] px-5 py-14 sm:px-8 sm:py-20">
          <h2 className="font-display text-[clamp(1.6rem,4vw,2.5rem)] font-semibold tracking-[-0.035em]">
            {t('visitor.apropos.believeTitle')}
          </h2>
          <div className="mt-9 border-y border-white/20">
            {beliefs.map((belief, index) => (
              <div key={belief.title} className="grid gap-2 border-b border-white/15 py-7 last:border-b-0 sm:grid-cols-[72px_minmax(0,1fr)] sm:gap-6">
                <span className="text-[13px] font-bold tabular-nums text-mint-300">0{index + 1}</span>
                <div>
                  <h3 className="text-[clamp(1.1rem,2.6vw,1.6rem)] font-semibold leading-snug">{belief.title}</h3>
                  <p className="mt-2 max-w-[78ch] text-[15px] leading-7 text-white/75">{belief.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4 — Preuves chiffrées issues de l'API, jamais inventées */}
      <section className="border-b border-[#E3E8EE] bg-white dark:border-white/10 dark:bg-[#08131f]">
        <div className="mx-auto grid w-full max-w-[1240px] grid-cols-1 gap-7 px-5 py-10 sm:grid-cols-3 sm:px-8 sm:py-12">
          {[
            { value: counts.centres, label: t('visitor.apropos.statsCentres') },
            { value: counts.medecins, label: t('visitor.apropos.statsMedecins') },
            { value: counts.personnels, label: t('visitor.apropos.statsPersonnels') },
          ].map((stat) => (
            <div key={stat.label as string}>
              <p className="font-display text-[clamp(2.2rem,5vw,3.2rem)] font-bold leading-none tracking-[-0.04em] tabular-nums text-[#102237] dark:text-white">{fmt(stat.value)}</p>
              <p className="mt-2 text-[14px] font-semibold text-[#35506B] dark:text-white/70">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 5 — Rejoindre, comme sur la référence */}
      <section className="bg-[var(--color-ms-50)] dark:bg-[#0a1622]">
        <div className="mx-auto max-w-[900px] px-5 py-14 text-center sm:px-8 sm:py-16">
          <h2 className="font-display text-[clamp(1.5rem,3.6vw,2.2rem)] font-semibold leading-tight tracking-[-0.035em] text-[#102237] dark:text-white">
            {t('visitor.apropos.ctaTitle')}
          </h2>
          <p className="mx-auto mt-4 max-w-[72ch] text-[15px] leading-7 text-[#35506B] dark:text-white/70">{t('visitor.apropos.ctaText')}</p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <ActionLink href="/register" primary>{t('visitor.apropos.ctaRegister')}</ActionLink>
            <ActionLink href="/contact">{t('visitor.apropos.ctaContact')}</ActionLink>
          </div>
        </div>
      </section>

      {/* 6 — Notre histoire, récit éditorial et photo réelle */}
      <section className="grid grid-cols-1 bg-white dark:bg-[#08131f] lg:grid-cols-2">
        <div className="min-h-[280px] bg-[#E7EBF1] sm:min-h-[400px] lg:min-h-[520px]">
          <img
            src="/images/landing/terrain-yaounde.jpg"
            alt={t('visitor.apropos.storyImageAlt') as string}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="flex flex-col justify-center px-5 py-12 sm:px-8 sm:py-16 lg:px-12 xl:px-20">
          <h2 className="font-display text-[clamp(1.7rem,4vw,2.6rem)] font-semibold tracking-[-0.035em] text-[#102237] dark:text-white">
            {t('visitor.apropos.storyTitle')}
          </h2>
          <p className="mt-6 hyphens-auto text-justify text-[15px] leading-[1.85] text-[#35506B] dark:text-white/75 sm:text-[16px]">
            {t('visitor.apropos.storyText')}
          </p>
          <p className="mt-5 inline-flex items-center gap-2 text-[13px] font-semibold text-[#1E7A93]">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            {t('visitor.apropos.missionLocation')} · {t('visitor.apropos.missionPhotoCaption')}
          </p>
        </div>
      </section>

      {/* 7 — Ce que la plateforme permet : liste éditoriale, pas une grille de cartes */}
      <section className="border-y border-[#E3E8EE] bg-[var(--color-ms-50)] dark:border-white/10 dark:bg-[#0a1622]">
        <div className="mx-auto w-full max-w-[1240px] px-5 py-14 sm:px-8 sm:py-20">
          <h2 className="font-display text-[clamp(1.6rem,3.8vw,2.3rem)] font-semibold tracking-[-0.035em] text-[#102237] dark:text-white">
            {t('visitor.apropos.usagesTitle')}
          </h2>
          <div className="mt-8 border-t border-[#D8DFE9] dark:border-white/10">
            {usages.map((usage, index) => (
              <div key={usage.title} className="grid gap-2 border-b border-[#D8DFE9] py-6 dark:border-white/10 sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-8">
                <h3 className="text-[16px] font-bold text-[#102237] dark:text-white"><span className="mr-3 text-[12px] tabular-nums text-[#1E7A93]">0{index + 1}</span>{usage.title}</h3>
                <p className="max-w-[82ch] text-[15px] leading-7 text-[#35506B] dark:text-white/70">{usage.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8 — Établissement en vedette (données live) */}
      <section className="bg-white py-14 dark:bg-[#08131f] sm:py-20">
        <div className="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <h2 className="font-display text-[clamp(1.6rem,3.8vw,2.3rem)] font-semibold tracking-[-0.035em] text-[#102237] dark:text-white">
                {t('visitor.apropos.facilitiesTitle')}
              </h2>
              <p className="mt-3 max-w-[72ch] text-[15px] leading-7 text-[#35506B] dark:text-white/70">{t('visitor.apropos.facilitiesLede')}</p>
            </div>
            {facilities.length > 1 ? (
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => moveFacility(-1)} aria-label={t('visitor.apropos.prev') as string} className="grid h-11 w-11 place-items-center border border-[#CBD8E4] text-[#102237] transition hover:border-[#0056D2] dark:border-white/15 dark:text-white">
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => moveFacility(1)} aria-label={t('visitor.apropos.next') as string} className="grid h-11 w-11 place-items-center border border-[#CBD8E4] text-[#102237] transition hover:border-[#0056D2] dark:border-white/15 dark:text-white">
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : null}
          </div>
          <div className="mt-8">
            <AnimatePresence mode="wait">
              {facilities.length > 0 ? (
                <FacilityShowcase
                  key={facilities[facilityIndex]?.id ?? 'empty'}
                  facility={facilities[facilityIndex]}
                  prevLabel={t('visitor.apropos.prev') as string}
                  nextLabel={t('visitor.apropos.next') as string}
                  mapLabel={t('visitor.apropos.facilitiesMapLink') as string}
                />
              ) : (
                <p className="border border-[#E3E8EE] p-12 text-center text-[15px] text-[#35506B] dark:border-white/10 dark:text-white/70">{t('visitor.apropos.facilitiesEmpty')}</p>
              )}
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* 9 — Les personnes, en portraits éditoriaux (fiches administrables) */}
      <section id="equipe" className="scroll-mt-16 bg-white dark:bg-[#08131f]">
        <div className="mx-auto w-full max-w-[1240px] px-5 pb-14 pt-14 sm:px-8 sm:pb-20 sm:pt-20">
          <h2 className="font-display text-[clamp(1.7rem,4vw,2.6rem)] font-semibold tracking-[-0.035em] text-[#102237] dark:text-white">
            {t('visitor.apropos.teamTitle')}
          </h2>
          <p className="mt-4 max-w-[78ch] text-[15px] leading-7 text-[#35506B] dark:text-white/70">{t('visitor.apropos.teamLede')}</p>
          <div className="mt-10 space-y-10">
            {members.map((member, index) => (
              <FounderRow key={member.id} member={member} t={t} index={index} />
            ))}
          </div>
        </div>
      </section>

      {/* 10 — En savoir plus : liens simples, comme sur la référence */}
      <section className="border-t border-[#E3E8EE] bg-[var(--color-ms-50)] dark:border-white/10 dark:bg-[#0a1622]">
        <div className="mx-auto w-full max-w-[1240px] px-5 py-14 sm:px-8">
          <h2 className="font-display text-[clamp(1.5rem,3.4vw,2.1rem)] font-semibold tracking-[-0.035em] text-[#102237] dark:text-white">
            {t('visitor.apropos.moreTitle')}
          </h2>
          <ul className="mt-6 grid gap-x-12 sm:grid-cols-2">
            {moreLinks.map((link) => (
              <li key={link.href} className="border-b border-[#D8DFE9] dark:border-white/10">
                <Link href={link.href} className="flex min-h-[56px] items-center justify-between gap-4 text-[15px] font-semibold text-[#102237] transition hover:text-[#0056D2] dark:text-white">
                  {link.label}<ArrowRight className="h-4 w-4 shrink-0 text-[#0056D2]" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 11 — Éditeur et cadre d'usage */}
      <section className="bg-white py-12 dark:bg-[#08131f] sm:py-14">
        <div className="mx-auto max-w-[980px] px-5 sm:px-8">
          <h2 className="font-display text-[16px] font-bold text-[#102237] dark:text-white">{t('visitor.apropos.legalTitle')}</h2>
          <p className="mt-3 text-[14px] leading-7 text-[#35506B] dark:text-white/70">{t('visitor.apropos.legalText')}</p>
          <p className="mt-4 text-[14px] leading-7 text-[#35506B] dark:text-white/70">{t('visitor.apropos.notMedicalText')}</p>
          <p className="mt-3 text-[14px] leading-7 text-[#35506B] dark:text-white/70">{t('visitor.apropos.verifiedText')}</p>
          <nav className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[13px] font-semibold text-[#0056D2]" aria-label={t('visitor.footer.legalAria')}>
            <Link href="/mentions-legales" className="underline underline-offset-4">{t('visitor.legal.mentions.title')}</Link>
            <Link href="/confidentialite" className="underline underline-offset-4">{t('visitor.legal.privacy.title')}</Link>
            <Link href="/conditions" className="underline underline-offset-4">{t('visitor.legal.terms.title')}</Link>
            <Link href="/donnees-de-sante" className="underline underline-offset-4">{t('visitor.legal.healthData.title')}</Link>
          </nav>
        </div>
      </section>

      <Modal isOpen={videoOpen} onClose={() => setVideoOpen(false)} title={t('visitor.apropos.videoTitle') as string} size="xl">
        <div className="aspect-video w-full bg-black">
          {videoOpen ? (
            <iframe
              className="h-full w-full"
              src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0&playsinline=1`}
              title={t('visitor.apropos.videoTitle') as string}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          ) : null}
        </div>
      </Modal>
    </div>
  )
}
