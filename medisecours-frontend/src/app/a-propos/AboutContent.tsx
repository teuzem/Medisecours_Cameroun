'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Globe2, Landmark, Play, TrendingUp, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import PartnerSection from '@/components/landing/PartnerSection'
import SocialIcon from '@/components/brand/SocialIcons'
import api from '@/api/axios'
import { SOCIAL_NETWORKS, resolveTeamPhoto, type TeamMember } from '@/lib/team'

type Translation = (key: string, options?: Record<string, unknown>) => unknown
type TextBlock = { title: string; text: string }

const VIDEO_ID = 'BRuR7UQKBTg'
const BELIEVE_ICONS = [Globe2, Users, TrendingUp, Landmark]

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

export default function AboutContent() {
  const { t } = useTranslation()
  const [videoOpen, setVideoOpen] = useState(false)
  const [team, setTeam] = useState<TeamMember[]>([])

  useEffect(() => {
    let cancelled = false
    api.get('/api/public/team-members')
      .then(({ data }) => {
        if (!cancelled && Array.isArray(data?.items)) setTeam(data.items)
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [])

  const members = team.length > 0
    ? [...team].sort((a, b) => Number(b.isFounder) - Number(a.isFounder) || a.displayOrder - b.displayOrder)
    : FALLBACK_FOUNDERS.map((founder, index) => ({ ...founder, id: -(index + 1), photo: null, photoPosition: 'center' as const, bio: null, displayOrder: index, isFounder: true, active: true }))

  const beliefs = objects(t('visitor.apropos.believe', { returnObjects: true }))
  const moreLinks = [
    { href: '/guide-utilisation', label: t('visitor.footer.guide') },
    { href: '/faq', label: t('visitor.footer.faqItem') },
    { href: '#equipe', label: t('visitor.footer.teamItem') },
    { href: '/contact', label: t('visitor.search.pageContact') },
  ]

  return (
    <div className="ms-page">
      {/* 1 — Hero : déclaration + vidéo, comme la page À propos de Coursera */}
      <section className="grid grid-cols-1 bg-primary-50 dark:bg-primary-900 lg:grid-cols-2" aria-label={t('visitor.apropos.title') as string}>
        <div className="ms-container flex flex-col justify-center py-14 sm:py-20 lg:py-24">
          <p className="ms-lede max-w-[62ch]">{t('visitor.apropos.intro')}</p>
          <h1 className="ms-display mt-6 max-w-[24ch] text-[clamp(2rem,4.4vw,3.5rem)] font-bold text-primary-800 dark:text-white">
            {t('visitor.apropos.heroBelief')}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setVideoOpen(true)}
          aria-label={t('visitor.apropos.openVideo') as string}
          className="group relative block h-[280px] w-full overflow-hidden bg-primary-900 sm:h-[420px] lg:h-full lg:min-h-[520px]"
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
        <div className="ms-container py-14 sm:py-20">
          <h2 className="ms-display text-[clamp(1.6rem,4vw,2.5rem)] font-semibold text-white">
            {t('visitor.apropos.believeTitle')}
          </h2>
          <div className="mt-10 grid gap-9 sm:grid-cols-2 lg:grid-cols-4">
            {beliefs.map((belief, index) => {
              const Icon = BELIEVE_ICONS[index] ?? Globe2
              return (
                <div key={belief.title}>
                  <Icon className="h-8 w-8 text-mint-300" strokeWidth={1.6} aria-hidden="true" />
                  <h3 className="mt-5 text-[17px] font-semibold leading-snug">{belief.title}</h3>
                  <p className="mt-3 text-[14px] leading-7 text-white/70">{belief.text}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 4 — Rejoindre la communauté */}
      <section className="bg-ms-50 py-14 sm:py-16">
        <div className="ms-container text-center">
          <h2 className="ms-display text-[clamp(1.5rem,3.6vw,2.2rem)] font-semibold text-primary-800">
            {t('visitor.apropos.ctaTitle')}
          </h2>
          <p className="mx-auto mt-4 max-w-[72ch] text-[15px] leading-7 text-primary-500">{t('visitor.apropos.ctaText')}</p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/register" className="ms-btn ms-btn--primary">{t('visitor.apropos.ctaRegister')}</Link>
            <Link href="/contact" className="ms-btn ms-btn--secondary">{t('visitor.apropos.ctaContact')}</Link>
          </div>
        </div>
      </section>

      {/* 5 — Notre histoire */}
      <section className="grid grid-cols-1 bg-white dark:bg-primary-900 lg:grid-cols-2">
        <div className="min-h-[300px] bg-ms-100 sm:min-h-[400px] lg:min-h-[520px]">
          <img
            src="/images/landing/terrain-yaounde.jpg"
            alt={t('visitor.apropos.storyImageAlt') as string}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="ms-container flex flex-col justify-center py-14 sm:py-20">
          <h2 className="ms-display text-[clamp(1.7rem,4vw,2.6rem)] font-semibold text-primary-800 dark:text-white">
            {t('visitor.apropos.storyTitle')}
          </h2>
          <p className="mt-6 text-[15px] leading-8 text-primary-500 dark:text-white/75">{t('visitor.apropos.storyText')}</p>
        </div>
      </section>

      {/* 6 — L'équipe : portraits simples, comme l'annuaire direction Coursera */}
      <section id="equipe" className="scroll-mt-16 bg-white py-14 dark:bg-primary-900 sm:py-20">
        <div className="ms-container">
          <h2 className="ms-display text-[clamp(1.7rem,4vw,2.6rem)] font-semibold text-primary-800 dark:text-white">
            {t('visitor.apropos.teamTitle')}
          </h2>
          <p className="mt-4 max-w-[80ch] text-[15px] leading-7 text-primary-500 dark:text-white/70">{t('visitor.apropos.teamLede')}</p>
          <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {members.map((member) => {
              const photo = resolveTeamPhoto(member.photo)
              const links = Object.entries(member.socialLinks ?? {}).filter(
                (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '',
              )
              return (
                <article key={member.id}>
                  <div className="aspect-[4/5] w-full overflow-hidden bg-ms-100">
                    {photo ? (
                      <img
                        src={photo}
                        alt={member.fullName}
                        loading="lazy"
                        className="h-full w-full object-cover"
                        style={{ objectPosition: member.photoPosition || 'center' }}
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center font-display text-5xl font-bold text-primary-500/40">
                        {initials(member.fullName)}
                      </div>
                    )}
                  </div>
                  <h3 className="mt-4 break-words text-[17px] font-bold text-primary-800 dark:text-white">{member.fullName}</h3>
                  <p className="mt-1 text-[14px] text-primary-500 dark:text-white/70">{member.role}</p>
                  {member.isFounder ? <div className="mt-3"><Badge tone="blue">{t('visitor.apropos.founderBadge') as string}</Badge></div> : null}
                  {links.length > 0 ? (
                    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                      {links.map(([network, url]) => (
                        <li key={network}>
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            title={network}
                            aria-label={`${member.fullName} — ${network}`}
                            className="inline-flex min-h-10 items-center gap-2 text-[13px] font-semibold text-primary-500 underline underline-offset-4 transition hover:text-primary-800 dark:text-mint-300"
                          >
                            <SocialIcon network={SOCIAL_NETWORKS.includes(network as (typeof SOCIAL_NETWORKS)[number]) ? network as (typeof SOCIAL_NETWORKS)[number] : 'website'} className="h-4 w-4" />
                            {network === 'website' ? t('visitor.apropos.websiteLabel') as string : network}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </article>
              )
            })}
          </div>
        </div>
      </section>

      {/* 7 — En savoir plus */}
      <section className="border-t border-primary-100 bg-ms-50 py-14 dark:border-white/10 dark:bg-primary-900">
        <div className="ms-container">
          <h2 className="ms-display text-[1.7rem] font-semibold text-primary-800 dark:text-white">
            {t('visitor.apropos.moreTitle')}
          </h2>
          <ul className="mt-6 grid gap-x-12 sm:grid-cols-2">
            {moreLinks.map((link) => (
              <li key={link.href} className="border-b border-primary-100 dark:border-white/10">
                <Link href={link.href} className="block min-h-[56px] py-4 text-[15px] font-semibold text-primary-800 transition hover:text-primary-500 dark:text-white">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 8 — Éditeur : texte continu, comme le pied de la référence */}
      <section className="bg-white py-10 dark:bg-primary-900">
        <div className="ms-container">
          <p className="text-[13px] leading-6 text-primary-500 dark:text-white/70">{t('visitor.apropos.legalText')}</p>
          <p className="mt-3 text-[13px] leading-6 text-primary-500 dark:text-white/70">{t('visitor.apropos.notMedicalText')}</p>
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
    </div>
  )
}
