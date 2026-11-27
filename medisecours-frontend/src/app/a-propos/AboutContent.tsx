'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Building2, Globe2, Landmark, MapPin, Play, TrendingUp, TriangleAlert, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import FeatureCard from '@/components/landing/FeatureCard'
import GeoDemo from '@/components/landing/GeoDemo'
import SosDemo from '@/components/landing/SosDemo'
import TeleconsultDemo from '@/components/landing/TeleconsultDemo'
import PartnerSection from '@/components/landing/PartnerSection'
import StoriesCarousel from '@/components/stories/StoriesCarousel'
import SocialIcon from '@/components/brand/SocialIcons'
import VerifiedMark from '@/components/ui/VerifiedMark'
import api from '@/api/axios'
import { SOCIAL_NETWORKS, resolveTeamPhoto, type TeamMember } from '@/lib/team'

type Translation = (key: string, options?: Record<string, unknown>) => unknown
type TextBlock = { title: string; text: string }
type TonePart = { text: string; tone?: 'plain' | 'red' | 'teal' | 'mint' }

const TONE_CLASSES: Record<NonNullable<TonePart['tone']>, string> = {
  plain: '',
  red: 'font-semibold text-[#C62E3B] dark:text-rose-300',
  teal: 'font-semibold text-[#1E7A93] dark:text-mint-300',
  mint: 'font-semibold text-mint-300',
}

const VIDEO_ID = 'BRuR7UQKBTg'
const BELIEVE_ICONS = [Globe2, Users, TrendingUp, Landmark]

const DEMOS = [
  { key: 'sos', Demo: SosDemo, titleKey: 'visitor.landing.v3.features.sos.cardTitle', noteKey: 'visitor.landing.v3.features.sos.cardNote' },
  { key: 'geo', Demo: GeoDemo, titleKey: 'visitor.landing.v3.features.geo.cardTitle', noteKey: 'visitor.landing.v3.features.geo.cardNote' },
  { key: 'teleconsult', Demo: TeleconsultDemo, titleKey: 'visitor.landing.v3.features.teleconsult.cardTitle', noteKey: 'visitor.landing.v3.features.teleconsult.cardNote' },
] as const

const FALLBACK_FOUNDERS: Array<Pick<TeamMember, 'fullName' | 'role' | 'socialLinks' | 'photo' | 'photoPosition'>> = [
  { fullName: 'NGOUMTSOP TEUZEM YEIAYEL', role: 'Cofondateur', socialLinks: { website: 'https://yeiayel.batirlepays.com' }, photo: '/images/equipe/yeiayel.jpeg', photoPosition: 'top' },
  { fullName: 'KAMSU TCHACHIM Brenda', role: 'Cofondatrice', socialLinks: { website: 'https://brenda.batirlepays.com' }, photo: '/images/equipe/brenda.jpeg', photoPosition: 'center' },
  { fullName: 'NGABA Rostand', role: 'Cofondateur', socialLinks: {}, photo: '/images/equipe/rostand.jpeg', photoPosition: 'center' },
]

function objects(raw: unknown): TextBlock[] {
  return (Array.isArray(raw) ? raw : []).filter(
    (item): item is TextBlock => typeof item === 'object' && item !== null && typeof (item as TextBlock).title === 'string',
  )
}

function toneParts(raw: unknown): TonePart[] {
  return (Array.isArray(raw) ? raw : []).filter(
    (item): item is TonePart => typeof item === 'object' && item !== null && typeof (item as TonePart).text === 'string',
  )
}

function Toned({ parts }: { parts: TonePart[] }) {
  return <>{parts.map((part, index) => <span key={index} className={TONE_CLASSES[part.tone ?? 'plain']}>{part.text}</span>)}</>
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('')
}

type Counts = { centres: number | null; medecins: number | null; personnels: number | null }

export default function AboutContent() {
  const { t, i18n } = useTranslation()
  const [videoOpen, setVideoOpen] = useState(false)
  const [detail, setDetail] = useState<string | null>(null)
  const [team, setTeam] = useState<TeamMember[]>([])
  const [counts, setCounts] = useState<Counts>({ centres: null, medecins: null, personnels: null })

  useEffect(() => {
    let cancelled = false
    api.get('/api/public/team-members')
      .then(({ data }) => {
        if (!cancelled && Array.isArray(data?.items)) setTeam(data.items)
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    let retryTimer = 0
    const load = async (attempt = 0) => {
      const [partenaires, medecins, personnels] = await Promise.allSettled([
        api.get('/api/public/partenaires', { timeout: 20_000 }),
        api.get('/api/medecins-publics', { params: { limit: 1 }, timeout: 20_000 }),
        api.get('/api/personnels-publics', { params: { limit: 1 }, timeout: 20_000 }),
      ])
      if (cancelled) return
      const next: Counts = {
        centres: partenaires.status === 'fulfilled' && typeof partenaires.value.data?.total === 'number' ? partenaires.value.data.total : null,
        medecins: medecins.status === 'fulfilled' && typeof medecins.value.data?.['hydra:totalItems'] === 'number' ? medecins.value.data['hydra:totalItems'] : null,
        personnels: personnels.status === 'fulfilled' && typeof personnels.value.data?.total === 'number' ? personnels.value.data.total : null,
      }
      if (attempt < 2 && Object.values(next).some((value) => value === null)) {
        retryTimer = window.setTimeout(() => { void load(attempt + 1) }, 1500 * (attempt + 1))
        return
      }
      setCounts(next)
    }
    void load()
    const interval = window.setInterval(() => { void load() }, 60_000)
    return () => { cancelled = true; window.clearInterval(interval); window.clearTimeout(retryTimer) }
  }, [])

  const members = team.length > 0
    ? [...team].sort((a, b) => Number(b.isFounder) - Number(a.isFounder) || a.displayOrder - b.displayOrder)
    : FALLBACK_FOUNDERS.map((founder, index) => ({ ...founder, id: -(index + 1), bio: null, displayOrder: index, isFounder: true, active: true }))

  const beliefs = objects(t('visitor.apropos.believe', { returnObjects: true }))
  const method = objects(t('visitor.apropos.method', { returnObjects: true }))
  const heroTitle = toneParts(t('visitor.apropos.heroTitleParts', { returnObjects: true }))
  const believeTitle = toneParts(t('visitor.apropos.believeTitleParts', { returnObjects: true }))
  const ctaTitle = toneParts(t('visitor.apropos.ctaTitleParts', { returnObjects: true }))
  const storyTitle = toneParts(t('visitor.apropos.storyTitleParts', { returnObjects: true }))
  const teamTitle = toneParts(t('visitor.apropos.teamTitleParts', { returnObjects: true }))
  const moreTitle = toneParts(t('visitor.apropos.moreTitleParts', { returnObjects: true }))
  const moreLinks = [
    { href: '/guide-utilisation', label: t('visitor.footer.guide') },
    { href: '/faq', label: t('visitor.footer.faqItem') },
    { href: '#equipe', label: t('visitor.footer.teamItem') },
    { href: '/espace-etablissement', label: t('visitor.apropos.partnerCta') },
    { href: '/confidentialite', label: t('visitor.legal.privacy.title') },
    { href: '/donnees-de-sante', label: t('visitor.legal.healthData.title') },
  ]
  const fmt = (value: number | null) => value === null ? '—' : new Intl.NumberFormat(i18n.language?.startsWith('en') ? 'en-US' : 'fr-FR').format(value)

  return (
    <div className="ms-page">
      {/* 1 — Hero : déclaration + vidéo, comme la page À propos de Coursera */}
      <section className="grid grid-cols-1 bg-primary-50 dark:bg-primary-900 md:grid-cols-2" aria-label={t('visitor.apropos.title') as string}>
        <div className="ms-container lg:max-w-none flex flex-col justify-center py-14 sm:py-20 lg:items-center lg:py-24 lg:text-center">
          <p className="mx-auto max-w-[62ch] hyphens-auto text-justify text-[1rem] leading-[1.72] text-[#35506B] dark:text-white/80 lg:max-w-none lg:text-center xl:text-[1.12rem] xl:leading-8">
            {t('visitor.apropos.intro')}
          </p>
          <h1 className="ms-display mx-auto mt-6 max-w-[24ch] text-balance text-[1.75rem] font-extrabold leading-[1.02] tracking-[-0.038em] text-[#102237] dark:text-white sm:text-4xl md:max-w-[26ch] md:text-[2.6rem] md:leading-[1.04] lg:max-w-[30ch] lg:text-[2.4rem] lg:leading-[1.1] xl:max-w-[28ch] xl:text-[clamp(2.8rem,3.1vw,3.4rem)]">
            <Toned parts={heroTitle} />
          </h1>
          <button
            type="button"
            onClick={() => setVideoOpen(true)}
            className="mt-9 inline-flex min-h-11 items-center gap-2 self-start text-[14px] font-bold text-[#0056D2] lg:self-center underline decoration-[#0056D2]/35 decoration-2 underline-offset-4 transition hover:text-[#102237] dark:text-mint-300"
          >
            <Play className="h-4 w-4" aria-hidden="true" />{t('visitor.apropos.openVideo')}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setVideoOpen(true)}
          aria-label={t('visitor.apropos.openVideo') as string}
          className="group relative block h-[280px] w-full overflow-hidden bg-primary-900 sm:h-[420px] md:h-full md:min-h-[480px] lg:min-h-[560px]"
        >
          <img
            src={`https://img.youtube.com/vi/${VIDEO_ID}/maxresdefault.jpg`}
            alt=""
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.01]"
          />
          <span className="absolute inset-0 grid place-items-center bg-primary-900/25" aria-hidden="true">
            <span className="grid h-[76px] w-[76px] place-items-center rounded-full border-[3px] border-white bg-primary-900/25 transition group-hover:bg-primary-900/40 sm:h-[92px] sm:w-[92px]">
              <Play className="ml-1 h-8 w-8 fill-white text-white sm:h-10 sm:w-10" />
            </span>
          </span>
          <span className="absolute bottom-4 left-5 right-5 text-left text-[13px] font-semibold text-white sm:bottom-6 sm:left-8">
            {t('visitor.apropos.videoCaption')}
          </span>
        </button>
      </section>

      {/* 2 — Mur des établissements (composant du projet, données live) */}
      <PartnerSection />

      {/* 3 — We believe : bandeau navy, quatre affirmations, sans cartes */}
      <section className="bg-primary-900 text-white">
        <div className="ms-container lg:max-w-none py-16 sm:py-20 lg:py-24">
          <h2 className="mx-auto text-center font-display text-[clamp(17px,5vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-white sm:text-[2rem] lg:text-[2.5rem]">
            <Toned parts={believeTitle} />
          </h2>
          <div className="mt-11 grid gap-y-10 sm:grid-cols-2 sm:gap-x-12 lg:grid-cols-4 lg:gap-x-12">
            {beliefs.map((belief, index) => {
              const Icon = BELIEVE_ICONS[index] ?? Globe2
              return (
                <div key={belief.title} className="text-center sm:text-center">
                  <Icon className="mx-auto h-8 w-8 text-mint-300" strokeWidth={1.6} aria-hidden="true" />
                  <h3 className="mt-6 text-[clamp(15px,2.2vw,17px)] font-extrabold leading-[1.2] tracking-[-0.02em] text-white sm:text-[18px]">
                    {belief.title}
                  </h3>
                  <p className="mt-3 text-justify text-[1rem] leading-[1.65] text-white/75 sm:text-[1.08rem] lg:text-[1.15rem]">
                    {belief.text}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 4 — Chiffres clés : données live, jamais estimées */}
      <section className="border-y border-primary-100 bg-white py-14 dark:border-white/10 dark:bg-primary-900 sm:py-16">
        <div className="ms-container lg:max-w-none text-center">
          <h2 className="mx-auto font-display text-[clamp(17px,5vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-[2.5rem]">
            {t('visitor.apropos.impactTitle')}
          </h2>
          <p className="mx-auto mt-4 max-w-[78ch] hyphens-auto text-justify text-[13px] leading-6 text-[#35506B] dark:text-white/70 sm:text-[15px] sm:leading-7 sm:hyphens-none lg:max-w-none lg:text-center">
            {t('visitor.apropos.impactLede')}
          </p>
          <p className="mx-auto mt-9 max-w-[70ch] lg:max-w-none text-balance font-display text-[clamp(1.25rem,3.2vw,2rem)] font-semibold leading-[1.35] tracking-[-0.03em] text-[#102237] dark:text-white">
            <span className="font-bold text-[#1E7A93] dark:text-mint-300">{fmt(counts.centres)}</span> {t('visitor.apropos.statsCentres')},{' '}
            <span className="font-bold text-[#C62E3B] dark:text-rose-300">{fmt(counts.medecins)}</span> {t('visitor.apropos.statsMedecins')} et{' '}
            <span className="font-bold text-[#1E7A93] dark:text-mint-300">{fmt(counts.personnels)}</span> {t('visitor.apropos.statsPersonnels')}.
          </p>
        </div>
      </section>

      {/* 5 — Rejoindre la communauté */}
      <section className="border-y border-primary-100 bg-ms-50 py-16 sm:py-20">
        <div className="ms-container lg:max-w-none text-center">
          <h2 className="ms-display mx-auto max-w-[30ch] text-[clamp(17px,4.4vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-[#102237] sm:text-[1.6rem] md:text-[2rem] lg:text-[2.35rem]">
            <Toned parts={ctaTitle} />
          </h2>
          <p className="mx-auto mt-5 max-w-[72ch] lg:max-w-none text-[1rem] leading-[1.65] text-[#35506B] sm:text-[1.15rem] lg:text-[1.22rem]">
            {t('visitor.apropos.ctaText')}
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/register" className="ms-btn ms-btn--primary min-h-[48px] px-7">{t('visitor.apropos.ctaRegister')}</Link>
            <Link href="/contact" className="ms-btn ms-btn--secondary min-h-[48px] px-7">{t('visitor.apropos.ctaContact')}</Link>
          </div>
        </div>
      </section>

      {/* 5 — Notre histoire */}
      <section className="grid grid-cols-1 bg-white dark:bg-primary-900 md:grid-cols-2">
        <div className="aspect-[4/3] bg-ms-100 sm:aspect-[16/10] md:aspect-auto md:min-h-[480px] lg:min-h-[560px]">
          <img
            src="/images/landing/terrain-yaounde.jpg"
            alt={t('visitor.apropos.storyImageAlt') as string}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="ms-container lg:max-w-none flex flex-col justify-center py-14 sm:py-20 lg:items-center lg:py-24 lg:text-center">
          <h2 className="font-display text-[clamp(17px,5vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-[2.5rem]">
            <Toned parts={storyTitle} />
          </h2>
          <p className="mx-auto mt-6 max-w-[68ch] hyphens-auto text-justify text-[1rem] leading-[1.65] text-[#35506B] dark:text-white/80 sm:text-[1.15rem] lg:max-w-none lg:text-[1.22rem] lg:text-center xl:text-[1.28rem]">
            {t('visitor.apropos.storyText')}
          </p>
          <p className="mt-7 inline-flex items-center gap-2 text-[13px] font-semibold text-[#1E7A93] dark:text-mint-300 lg:justify-center">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            {t('visitor.apropos.missionLocation')} · {t('visitor.apropos.missionPhotoCaption')}
          </p>
        </div>
      </section>

      {/* 6 — Domaines d'action : liste éditoriale, comme « Our Work » des agences de santé */}
      <section className="border-y border-primary-100 bg-[var(--color-ms-50)] py-16 dark:border-white/10 dark:bg-primary-900 sm:py-20">
        <div className="ms-container lg:max-w-none">
          <h2 className="mx-auto text-center font-display text-[clamp(17px,5vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-[2.5rem]">
            {t('visitor.apropos.usagesTitle')}
          </h2>
          <div className="mx-auto mt-10 grid max-w-[1280px] gap-4 lg:max-w-none lg:grid-cols-3">
            {DEMOS.map(({ key, Demo, titleKey, noteKey }) => (
              <FeatureCard
                key={key}
                title={t(titleKey) as string}
                note={t(noteKey) as string}
                detailsLabel={t('visitor.landing.v3.features.details') as string}
                onDetails={() => setDetail(key)}
              >
                <Demo />
              </FeatureCard>
            ))}
          </div>
        </div>
      </section>

      {/* 7 — Sources et méthode : liste éditoriale, puis bandeau d'avertissement */}
      <section className="bg-white py-16 dark:bg-primary-900 sm:py-20">
        <div className="ms-container lg:max-w-none">
          <h2 className="mx-auto text-center font-display text-[clamp(17px,5vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-[2.5rem]">
            {t('visitor.apropos.methodTitle')}
          </h2>
          <p className="mx-auto mt-4 max-w-[80ch] lg:max-w-none text-center text-[13px] leading-6 text-[#35506B] dark:text-white/70 sm:text-[15px] sm:leading-7">
            {t('visitor.apropos.methodLede')}
          </p>
          <ul className="mx-auto mt-10 grid max-w-[1240px] gap-x-12 border-t border-primary-100 dark:border-white/10 lg:max-w-none lg:grid-cols-2">
            {method.map((item, index) => (
              <li
                key={item.title}
                className={`flex gap-4 border-b border-primary-100 py-7 dark:border-white/10 sm:gap-6 lg:flex-col lg:items-center lg:gap-3 lg:px-8 lg:text-center ${index % 2 === 1 ? 'lg:border-l dark:lg:border-white/10' : ''}`}
              >
                <VerifiedMark className="mt-1 h-5 w-5 shrink-0 lg:mt-0" />
                <div>
                  <h3 className="text-[16px] font-extrabold text-[#1E7A93] dark:text-mint-300">{item.title}</h3>
                  <p className="mx-auto mt-2 max-w-[68ch] hyphens-auto text-justify text-[15px] leading-7 text-[#35506B] dark:text-white/70 sm:hyphens-none lg:max-w-none lg:text-center">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-primary-900 text-white">
        <div className="ms-container lg:max-w-none flex flex-col items-center py-14 text-center sm:py-16 lg:py-24">
          <TriangleAlert className="h-10 w-10 text-mint-300" strokeWidth={1.5} aria-hidden="true" />
          <p className="mt-6 font-display text-[clamp(1.4rem,3.2vw,2.4rem)] font-extrabold leading-tight tracking-[-0.03em] text-mint-300">
            {t('visitor.components.medicalDisclaimer.warningTitle')}
          </p>
          <p className="mt-5 max-w-[80ch] lg:max-w-none hyphens-auto text-justify text-[clamp(1rem,1.7vw,1.3rem)] leading-[1.7] text-white/85 lg:px-12">
            {t('visitor.apropos.notMedicalText')}
          </p>
          <Link href="/sos" className="mt-8 inline-flex min-h-12 items-center gap-2 text-[clamp(0.95rem,1.3vw,1.1rem)] font-bold text-white underline decoration-mint-300 decoration-2 underline-offset-4 transition hover:text-mint-200">
            {t('visitor.footer.sosItem')}<ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* 8 — L'équipe : portraits cadrés, cartes feuille blanche */}
      <section id="equipe" className="scroll-mt-16 border-t border-primary-100 bg-ms-50 py-16 dark:border-white/10 dark:bg-primary-900 sm:py-20 lg:py-24">
        <div className="ms-container lg:max-w-none">
          <div className="border-b border-primary-100 pb-8 dark:border-white/10">
            <h2 className="mx-auto text-center font-display text-[clamp(17px,5vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-[2.5rem]">
              <Toned parts={teamTitle} />
            </h2>
            <p className="mx-auto mt-4 max-w-[80ch] lg:max-w-none text-center text-[13px] leading-6 text-[#35506B] dark:text-white/70 sm:text-[15px] xl:text-[1.05rem]">
              {t('visitor.apropos.teamLede')}
            </p>
          </div>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 md:grid-cols-3 lg:gap-7">
            {members.map((member) => {
              const photo = resolveTeamPhoto(member.photo)
              const links = Object.entries(member.socialLinks ?? {}).filter(
                (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '',
              )
              return (
                <article key={member.id} className="group ms-card ms-card--hover flex h-full flex-col overflow-hidden dark:bg-white/5">
                  <div className="aspect-[5/6] w-full overflow-hidden border-b border-primary-100 bg-ms-100 sm:aspect-[4/5] dark:border-white/10">
                    {photo ? (
                      <img
                        src={photo}
                        alt={member.fullName}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                        style={{ objectPosition: member.photoPosition || 'center' }}
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center font-display text-5xl font-bold text-primary-500/40">
                        {initials(member.fullName)}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <h3 className="break-words font-display text-[17px] font-extrabold leading-[1.2] tracking-[-0.02em] text-[#102237] dark:text-white sm:text-[18px]">{member.fullName}</h3>
                    <p className="mt-1 text-[14px] leading-6 text-[#35506B] dark:text-white/70">{member.role}</p>
                    {member.isFounder ? <div className="mt-4"><Badge tone="blue">{t('visitor.apropos.founderBadge') as string}</Badge></div> : null}
                    {member.bio ? <p className="mt-4 text-[13px] leading-6 text-primary-500 dark:text-white/70">{member.bio}</p> : null}
                    {links.length > 0 ? (
                      <ul className="mt-auto flex flex-wrap gap-2 pt-6">
                        {links.map(([network, url]) => (
                          <li key={network}>
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              title={network}
                              aria-label={`${member.fullName} — ${network}`}
                              className="inline-flex min-h-9 items-center gap-2 border border-primary-100 bg-white px-3 text-[12px] font-semibold text-primary-500 transition hover:border-primary-300 hover:text-primary-800 dark:border-white/15 dark:bg-white/5 dark:text-white/75"
                            >
                              <SocialIcon network={SOCIAL_NETWORKS.includes(network as (typeof SOCIAL_NETWORKS)[number]) ? network as (typeof SOCIAL_NETWORKS)[number] : 'website'} className="h-3.5 w-3.5" />
                              {network === 'website' ? t('visitor.apropos.websiteLabel') as string : network}
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      {/* 9 — Devenir partenaire */}
      <section className="border-t border-primary-100 bg-white py-12 dark:border-white/10 dark:bg-primary-900 sm:py-14">
        <div className="ms-container lg:max-w-none text-center">
          <h2 className="mx-auto font-display text-[clamp(17px,5vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-[2.5rem]">
            {t('visitor.apropos.partnerTitle')}
          </h2>
          <p className="mx-auto mt-4 max-w-[72ch] lg:max-w-none text-[15px] leading-7 text-[#35506B] dark:text-white/70">{t('visitor.apropos.partnerText')}</p>
          <div className="mt-7 flex justify-center">
            <Link href="/espace-etablissement" className="ms-btn ms-btn--primary min-h-[48px] px-7">
              <ArrowRight className="h-4 w-4" aria-hidden="true" />{t('visitor.apropos.partnerCta')}
            </Link>
          </div>
        </div>
      </section>

      {/* 10 — Histoires de terrain (composant du projet, données live) */}
      <StoriesCarousel />

      {/* 11 — En savoir plus */}
      <section className="border-t border-primary-100 bg-ms-50 py-16 dark:border-white/10 dark:bg-primary-900">
        <div className="ms-container lg:max-w-none">
          <h2 className="mx-auto text-center font-display text-[clamp(17px,5vw,24px)] font-extrabold leading-[1.16] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-[2.5rem]">
            <Toned parts={moreTitle} />
          </h2>
          <ul className="mt-7 grid gap-x-16 sm:grid-cols-2">
            {moreLinks.map((link) => (
              <li key={link.href} className="border-b border-primary-100 dark:border-white/10">
                <Link href={link.href} className="block min-h-[56px] py-4 text-[15px] font-bold text-[#102237] transition hover:text-[#1E7A93] dark:text-white sm:text-[16px]">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 8 — Éditeur : texte continu, comme le pied de la référence */}
      <section className="bg-white py-10 dark:bg-primary-900">
        <div className="ms-container lg:max-w-none">
          <p className="text-justify text-[13px] leading-6 text-[#35506B] dark:text-white/70 sm:text-[14px] sm:leading-7 lg:text-center">{t('visitor.apropos.legalText')}</p>
          <p className="mt-3 text-justify text-[13px] leading-6 text-[#35506B] dark:text-white/70 sm:text-[14px] sm:leading-7 lg:text-center">{t('visitor.apropos.notMedicalText')}</p>
          <nav className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px] font-semibold text-primary-500 underline underline-offset-4 dark:text-mint-300" aria-label={t('visitor.footer.legalAria')}>
            <Link href="/mentions-legales">{t('visitor.legal.mentions.title')}</Link>
            <Link href="/confidentialite">{t('visitor.legal.privacy.title')}</Link>
            <Link href="/conditions">{t('visitor.legal.terms.title')}</Link>
            <Link href="/donnees-de-sante">{t('visitor.legal.healthData.title')}</Link>
          </nav>
        </div>
      </section>

      <Modal isOpen={videoOpen} onClose={() => setVideoOpen(false)} title={t('visitor.apropos.videoTitle') as string} size="xl">
        <div className="aspect-video w-full bg-primary-900">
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

      <Modal isOpen={detail !== null} onClose={() => setDetail(null)} title={t(DEMOS.find((item) => item.key === detail)?.titleKey ?? '') as string}>
        <p className="text-[15px] leading-7 text-[#35506B] dark:text-white/70">{t(DEMOS.find((item) => item.key === detail)?.noteKey ?? '')}</p>
        <p className="mt-4 text-[14px] leading-7 text-[#35506B] dark:text-white/70">{t('visitor.apropos.verifiedText')}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/carte" className="ms-btn ms-btn--primary" onClick={() => setDetail(null)}>{t('visitor.footer.carteItem')}</Link>
          <Link href="/sos" className="ms-btn ms-btn--secondary" onClick={() => setDetail(null)}>{t('visitor.footer.sosItem')}</Link>
        </div>
      </Modal>
    </div>
  )
}
