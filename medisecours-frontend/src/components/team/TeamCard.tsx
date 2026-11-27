'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import Badge from '@/components/ui/Badge'
import SocialIcon from '@/components/brand/SocialIcons'
import { SOCIAL_NETWORKS, resolveTeamPhoto, type TeamMember } from '@/lib/team'

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('')
}

/** Carte de l'équipe partagée entre la page À propos et l'annuaire /equipe. */
export default function TeamCard({ member, compact = false }: { member: TeamMember; compact?: boolean }) {
  const { t } = useTranslation()
  const [broken, setBroken] = useState(false)
  const photo = !broken ? resolveTeamPhoto(member.photo) : null
  const links = Object.entries(member.socialLinks ?? {}).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '',
  )

  return (
    <article className={`ms-card ms-card--hover group flex h-full overflow-hidden dark:bg-white/5 ${compact ? 'flex-row gap-0' : 'flex-col'}`}>
      <div className={`relative shrink-0 overflow-hidden bg-ms-100 ${compact ? 'w-[112px] sm:w-[150px]' : 'aspect-[5/6] w-full border-b border-primary-100 dark:border-white/10 sm:aspect-[4/5]'}`}>
        {photo ? (
          <img
            src={photo}
            alt={member.fullName}
            loading="lazy"
            onError={() => setBroken(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
            style={{ objectPosition: member.photoPosition || 'center' }}
          />
        ) : (
          <div className="grid h-full w-full place-items-center font-display text-4xl font-bold text-primary-500/40">
            {initials(member.fullName)}
          </div>
        )}
      </div>
      <div className={`flex min-w-0 flex-1 flex-col ${compact ? 'p-4 sm:p-5' : 'p-6'}`}>
        <h3 className="break-words font-display text-[17px] font-extrabold leading-snug tracking-[-0.02em] text-[#102237] dark:text-white sm:text-[18px]">
          {member.fullName}
        </h3>
        <p className="mt-1 text-[14px] leading-6 text-[#35506B] dark:text-white/70">{member.role}</p>
        {member.isFounder ? <div className="mt-3"><Badge tone="blue">{t('visitor.apropos.founderBadge') as string}</Badge></div> : null}
        {member.bio ? <p className="mt-3 text-[13px] leading-6 text-[#35506B] dark:text-white/70">{member.bio}</p> : null}
        {links.length > 0 ? (
          <ul className="mt-auto flex flex-wrap gap-2 pt-5">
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
}
