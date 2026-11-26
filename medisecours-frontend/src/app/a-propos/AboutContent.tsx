'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Cross,
  MapPin,
  ShieldCheck,
  Stethoscope,
  TriangleAlert,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import SocialIcon from '@/components/brand/SocialIcons'
import api from '@/api/axios'
import { resolveImgPath } from '@/lib/config'
import { SOCIAL_NETWORKS, type TeamMember } from '@/lib/team'

const COVERS = [
  { icon: Cross, titleKey: 'visitor.apropos.coversFirstAidTitle', descKey: 'visitor.apropos.coversFirstAidDesc' },
  { icon: Activity, titleKey: 'visitor.apropos.coversOrientationTitle', descKey: 'visitor.apropos.coversOrientationDesc' },
  { icon: MapPin, titleKey: 'visitor.apropos.coversMapTitle', descKey: 'visitor.apropos.coversMapDesc' },
  { icon: ShieldCheck, titleKey: 'visitor.apropos.coversSosTitle', descKey: 'visitor.apropos.coversSosDesc' },
  { icon: Stethoscope, titleKey: 'visitor.apropos.coversProTitle', descKey: 'visitor.apropos.coversProDesc' },
] as const

type Facility = { id: number; nom: string; ville?: string | null; type?: string | null; logoUrl?: string | null }

const FALLBACK_FOUNDERS: Array<Pick<TeamMember, 'fullName' | 'role' | 'socialLinks'>> = [
  { fullName: 'NGOUMTSOP TEUZEM YEIAYEL', role: 'Cofondateur', socialLinks: { website: 'https://yeiayel.batirlepays.com' } },
  { fullName: 'KAMSU TCHACHIM Brenda', role: 'Cofondatrice', socialLinks: { website: 'https://brenda.batirlepays.com' } },
  { fullName: 'NGABA Rostand', role: 'Cofondateur', socialLinks: {} },
]

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function TeamCard({ member, t }: { member: Pick<TeamMember, 'fullName' | 'role' | 'photo' | 'photoPosition' | 'bio' | 'socialLinks'>; t: (key: string, options?: Record<string, unknown>) => unknown }) {
  const [broken, setBroken] = useState(false)
  const photo = member.photo && !broken ? resolveImgPath(member.photo) : null
  const links = Object.entries(member.socialLinks ?? {}).filter(([, url]) => typeof url === 'string' && url !== '')

  return (
    <article className="flex h-full flex-col border border-primary-500/15 bg-white dark:border-white/10 dark:bg-white/5">
      <div className="relative h-[340px] w-full overflow-hidden bg-[#E7EBF1] dark:bg-white/5 sm:h-[400px]">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo}
            alt=""
            onError={() => setBroken(true)}
            className="h-full w-full object-cover"
            style={{ objectPosition: member.photoPosition || 'center' }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-display text-5xl font-bold text-primary-500/60 dark:text-white/40">
            {initials(member.fullName)}
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0B1A33]/70 to-transparent" aria-hidden="true" />
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h3 className="font-display text-lg font-bold leading-7 text-primary-900 dark:text-white">{member.fullName}</h3>
        <p className="mt-1 text-[13px] font-semibold text-mint-700 dark:text-mint-300">{member.role}</p>
        {member.bio ? <p className="mt-3 text-sm leading-7 text-primary-700 dark:text-primary-100">{member.bio}</p> : null}
        {links.length > 0 ? (
          <div className="mt-auto flex flex-wrap gap-2 pt-5">
            {links.map(([network, url]) => (
              <a
                key={network}
                href={url}
                target="_blank"
                rel="noreferrer"
                title={network}
                aria-label={`${member.fullName} — ${network}`}
                className="group grid h-9 w-9 place-items-center border border-primary-500/15 bg-white p-1.5 transition hover:border-mint-500 dark:border-white/15 dark:bg-white/5"
              >
                <SocialIcon network={SOCIAL_NETWORKS.includes(network as (typeof SOCIAL_NETWORKS)[number]) ? network as (typeof SOCIAL_NETWORKS)[number] : 'website'} className="h-full w-full" />
              </a>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  )
}

function FacilitySlide({ facility }: { facility: Facility }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -24 }}
      transition={{ duration: 0.45 }}
      className="mx-auto w-full max-w-[760px] px-5 text-center"
    >
      <div className="mx-auto flex h-[320px] w-full max-w-[420px] items-center justify-center border border-primary-500/15 bg-white p-10 shadow-[var(--shadow-card)] dark:border-white/10 dark:bg-white/5 sm:h-[380px]">
        {facility.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={resolveImgPath(facility.logoUrl)} alt={facility.nom} className="max-h-[220px] max-w-full object-contain" />
        ) : (
          <Building2 className="h-20 w-20 text-primary-500/50 dark:text-white/40" aria-hidden="true" />
        )}
      </div>
      <h3 className="mt-7 font-display text-2xl font-bold text-primary-900 dark:text-white">{facility.nom}</h3>
      <p className="mt-2 text-sm font-semibold text-primary-600 dark:text-primary-100">
        {[facility.type, facility.ville].filter(Boolean).join(' · ')}
      </p>
    </motion.div>
  )
}

export default function AboutContent() {
  const { t } = useTranslation()
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [team, setTeam] = useState<TeamMember[]>([])
  const [facilityIndex, setFacilityIndex] = useState(0)

  useEffect(() => {
    let cancelled = false
    api.get('/api/public/partenaires', { timeout: 20000 })
      .then(({ data }) => {
        if (!cancelled) setFacilities(Array.isArray(data?.partenaires) ? data.partenaires : [])
      })
      .catch(() => undefined)
    api.get('/api/public/team-members')
      .then(({ data }) => {
        if (!cancelled) setTeam(Array.isArray(data?.items) ? data.items : [])
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (facilities.length < 2) return
    const id = window.setInterval(() => setFacilityIndex((current) => (current + 1) % facilities.length), 9000)
    return () => window.clearInterval(id)
  }, [facilities.length])

  const members = useMemo(() => {
    if (team.length === 0) {
      return FALLBACK_FOUNDERS.map((founder, index) => ({ ...founder, id: -(index + 1), photo: null, photoPosition: 'center' as const, bio: null, displayOrder: index, isFounder: true, active: true }))
    }
    return [...team].sort((a, b) => Number(b.isFounder) - Number(a.isFounder) || a.displayOrder - b.displayOrder)
  }, [team])

  const moveFacility = (direction: number) => {
    if (facilities.length === 0) return
    setFacilityIndex((current) => (current + direction + facilities.length) % facilities.length)
  }

  return (
    <div className="ms-page">
      {/* Hero — vidéo du Cameroun qui se prépare aux urgences */}
      <header className="relative isolate min-h-[620px] overflow-hidden bg-[#0B1A33] text-white sm:min-h-[700px]">
        <iframe
          className="pointer-events-none absolute inset-0 h-full w-full scale-[1.06]"
          src="https://www.youtube-nocookie.com/embed/BRuR7UQKBTg?autoplay=1&mute=1&loop=1&playlist=BRuR7UQKBTg&controls=0&modestbranding=1&rel=0&playsinline=1"
          title={t('visitor.apropos.videoTitle') as string}
          allow="autoplay; encrypted-media; picture-in-picture"
          tabIndex={-1}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B1A33]/90 via-[#0B1A33]/70 to-[#0B1A33]/95" aria-hidden="true" />
        <div className="relative mx-auto flex min-h-[620px] w-full max-w-[1180px] flex-col justify-center px-5 py-20 sm:min-h-[700px] sm:px-8">
          <h1 className="ms-display max-w-[16ch] text-4xl font-bold leading-[1.05] sm:text-6xl">{t('visitor.apropos.title')}</h1>
          <p className="mt-7 max-w-[64ch] text-[16px] leading-8 text-white/85 sm:text-[19px]">{t('visitor.apropos.intro')}</p>
          <p className="mt-4 max-w-[60ch] text-sm leading-7 text-mint-300">{t('visitor.apropos.videoCaption')}</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link href="/register" className="inline-flex min-h-[52px] items-center justify-center gap-2 bg-mint-400 px-7 text-sm font-bold text-[#0B1A33] transition hover:bg-mint-300">
              {t('visitor.apropos.ctaRegister')}<ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/contact" className="inline-flex min-h-[52px] items-center justify-center gap-2 border border-white/30 px-7 text-sm font-bold text-white transition hover:bg-white/10">
              {t('visitor.apropos.ctaContact')}
            </Link>
          </div>
        </div>
      </header>

      {/* Mission */}
      <section className="mx-auto w-full max-w-[1180px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
          <div>
            <h2 className="ms-display text-3xl font-bold text-primary-900 dark:text-white sm:text-4xl">{t('visitor.apropos.missionTitle')}</h2>
            <p className="mt-6 text-[15px] leading-8 text-primary-700 dark:text-primary-100">{t('visitor.apropos.missionText')}</p>
            <p className="mt-5 text-[15px] leading-8 text-primary-700 dark:text-primary-100">{t('visitor.apropos.storyText')}</p>
          </div>
          <div className="relative h-[320px] overflow-hidden border border-primary-500/15 sm:h-[420px] dark:border-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/landing/terrain-yaounde.jpg" alt={t('visitor.apropos.storyImageAlt') as string} className="h-full w-full object-cover" />
          </div>
        </div>
      </section>

      {/* Ce que la plateforme couvre */}
      <section className="border-y border-primary-500/10 bg-[#F4F2EE] py-16 dark:border-white/10 dark:bg-primary-900/40 sm:py-20">
        <div className="mx-auto w-full max-w-[1180px] px-5 sm:px-8">
          <h2 className="ms-display text-3xl font-bold text-primary-900 dark:text-white sm:text-4xl">{t('visitor.apropos.coversTitle')}</h2>
          <ul className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {COVERS.map(({ icon: Icon, titleKey, descKey }) => (
              <li key={titleKey} className="border border-primary-500/15 bg-white p-6 dark:border-white/10 dark:bg-white/5">
                <span className="grid h-12 w-12 place-items-center border border-primary-500/20 text-primary-900 dark:border-white/15 dark:text-mint-300" aria-hidden="true">
                  <Icon size={22} strokeWidth={1.7} />
                </span>
                <h3 className="mt-5 text-base font-bold text-primary-900 dark:text-white">{t(titleKey)}</h3>
                <p className="mt-2 text-sm leading-7 text-primary-700 dark:text-primary-100">{t(descKey)}</p>
              </li>
            ))}
            <li className="flex flex-col justify-between bg-[#0F2C52] p-6 text-white">
              <div>
                <Building2 size={22} className="text-mint-300" aria-hidden="true" />
                <p className="mt-4 text-sm font-semibold leading-7">{t('visitor.footer.ctaDescription')}</p>
              </div>
              <Link href="/carte" className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-mint-300 hover:text-mint-200">
                {t('visitor.footer.findCentre')}<ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </li>
          </ul>
        </div>
      </section>

      {/* Carrousel des établissements, hauteur augmentée */}
      <section className="border-b border-primary-500/10 bg-white py-16 dark:border-white/10 dark:bg-[#08131f] sm:py-20" aria-label={t('visitor.apropos.facilitiesTitle') as string}>
        <div className="mx-auto w-full max-w-[1180px] px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <h2 className="ms-display text-3xl font-bold text-primary-900 dark:text-white sm:text-4xl">{t('visitor.apropos.facilitiesTitle')}</h2>
              <p className="mt-3 max-w-[68ch] text-[15px] leading-7 text-primary-700 dark:text-primary-100">{t('visitor.apropos.facilitiesLede')}</p>
            </div>
            {facilities.length > 1 ? (
              <div className="flex gap-2">
                <button type="button" onClick={() => moveFacility(-1)} aria-label={t('visitor.apropos.prev') as string} className="grid h-11 w-11 place-items-center border border-primary-500/20 text-primary-900 transition hover:border-mint-500 dark:border-white/15 dark:text-white">
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => moveFacility(1)} aria-label={t('visitor.apropos.next') as string} className="grid h-11 w-11 place-items-center border border-primary-500/20 text-primary-900 transition hover:border-mint-500 dark:border-white/15 dark:text-white">
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : null}
          </div>

          <div className="relative mt-9 min-h-[520px] border-y border-primary-500/10 py-10 dark:border-white/10 sm:min-h-[600px]">
            <AnimatePresence mode="wait">
              {facilities.length > 0 ? (
                <FacilitySlide key={facilities[facilityIndex]?.id} facility={facilities[facilityIndex]} />
              ) : (
                <p className="py-24 text-center text-sm text-primary-500">{t('visitor.apropos.facilitiesEmpty')}</p>
              )}
            </AnimatePresence>
          </div>
          {facilities.length > 1 ? (
            <div className="mt-5 flex justify-center gap-1.5" aria-hidden="true">
              {facilities.slice(0, 12).map((facility, index) => (
                <button
                  key={facility.id}
                  type="button"
                  onClick={() => setFacilityIndex(index)}
                  aria-label={facility.nom}
                  className={`h-2 w-2 border transition ${index === facilityIndex ? 'border-mint-600 bg-mint-500' : 'border-primary-500/30 bg-transparent'}`}
                />
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {/* Équipe configurable depuis l'administration */}
      <section className="mx-auto w-full max-w-[1180px] px-5 py-16 sm:px-8 sm:py-20">
        <h2 className="ms-display text-3xl font-bold text-primary-900 dark:text-white sm:text-4xl">{t('visitor.apropos.teamTitle')}</h2>
        <p className="mt-4 max-w-[70ch] text-[15px] leading-7 text-primary-700 dark:text-primary-100">{t('visitor.apropos.teamLede')}</p>
        <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {members.map((member) => (
            <TeamCard key={member.id} member={member} t={t} />
          ))}
        </div>
      </section>

      {/* Ce que la plateforme n'est pas */}
      <section className="border-t border-primary-500/10 bg-[#F4F2EE] py-16 dark:border-white/10 dark:bg-primary-900/40 sm:py-20">
        <div className="mx-auto grid w-full max-w-[1180px] gap-4 px-5 sm:px-8 lg:grid-cols-2">
          <div className="border border-primary-500/15 bg-white p-6 dark:border-white/10 dark:bg-white/5">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-primary-900 dark:text-white">
              <TriangleAlert size={17} className="text-urgence-600 dark:text-urgence-400" aria-hidden="true" />
              {t('visitor.apropos.notMedicalTitle')}
            </span>
            <p className="mt-4 text-sm leading-7 text-primary-700 dark:text-primary-100">{t('visitor.apropos.notMedicalText')}</p>
          </div>
          <div className="border border-primary-500/15 bg-white p-6 dark:border-white/10 dark:bg-white/5">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-primary-900 dark:text-white">
              <Check size={17} className="text-mint-600 dark:text-mint-300" aria-hidden="true" />
              {t('visitor.apropos.verifiedTitle')}
            </span>
            <p className="mt-4 text-sm leading-7 text-primary-700 dark:text-primary-100">{t('visitor.apropos.verifiedText')}</p>
          </div>
        </div>
      </section>

      {/* Éditeur et liens légaux */}
      <section className="mx-auto w-full max-w-[1180px] px-5 py-14 sm:px-8">
        <h2 className="font-display text-lg font-bold text-primary-900 dark:text-white">{t('visitor.apropos.legalTitle')}</h2>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-primary-700 dark:text-primary-100">{t('visitor.apropos.legalText')}</p>
        <nav className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-mint-700 dark:text-mint-300" aria-label={t('visitor.footer.legalAria')}>
          <Link href="/mentions-legales" className="underline underline-offset-4">{t('visitor.legal.mentions.title')}</Link>
          <Link href="/confidentialite" className="underline underline-offset-4">{t('visitor.legal.privacy.title')}</Link>
          <Link href="/conditions" className="underline underline-offset-4">{t('visitor.legal.terms.title')}</Link>
        </nav>
      </section>
    </div>
  )
}
