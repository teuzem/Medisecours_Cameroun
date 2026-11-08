'use client'

import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowUpRight,
  BadgeCheck,
  Building2,
  FlaskConical,
  HeartPulse,
  Library,
  MapPin,
  ScanLine,
  Star,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { usePhotoSrc } from '../../hooks/usePhotoSrc'
import {
  personnelFullName,
  personnelInitials,
  personnelRoleLabel,
  type PersonnelPublic,
} from '../../lib/personnel'

const ROLE_ICON: Record<string, LucideIcon> = {
  RECEPTIONNISTE: Building2,
  INFIRMIER: Stethoscope,
  AIDE_SOIGNANT: Stethoscope,
  PHARMACIEN: Building2,
  AMBULANCIER: MapPin,
  SAGE_FEMME: HeartPulse,
  TECHNICIEN_LABO: FlaskConical,
  MANIPULATEUR_RADIO: ScanLine,
  ARCHIVISTE: Library,
}

const ROLE_TONE: Record<string, string> = {
  RECEPTIONNISTE: 'bg-[#EAF0F7] text-[#1E3A5F]',
  INFIRMIER: 'bg-[#E7F7F0] text-[#14735A]',
  AIDE_SOIGNANT: 'bg-[#E7F7F0] text-[#14735A]',
  PHARMACIEN: 'bg-[#F1ECFF] text-[#5140A8]',
  AMBULANCIER: 'bg-[#FFEDEA] text-[#B23A2E]',
  SAGE_FEMME: 'bg-[#FDEBF2] text-[#A02C66]',
  TECHNICIEN_LABO: 'bg-[#FFF4DA] text-[#8A5A00]',
  MANIPULATEUR_RADIO: 'bg-[#E7F0FA] text-[#2B5F9E]',
  ARCHIVISTE: 'bg-[#EFE9DC] text-[#7A5C2E]',
}

function Stars({ note }: { note: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`h-3 w-3 ${
            value <= Math.round(note) ? 'fill-amber-400 text-amber-400' : 'text-slate-200 dark:text-slate-700'
          }`}
        />
      ))}
    </span>
  )
}

/**
 * Carte de présentation d'un professionnel de santé.
 *
 * Réutilisée par l'annuaire public, l'équipe d'un établissement côté patient
 * et les suggestions de confrères sur un profil. La photo réelle est toujours
 * privilégiée ; les initiales ne servent que lorsqu'aucune photo n'est
 * disponible.
 */
export default function PersonnelCard({
  personnel,
  compact = false,
  className = '',
}: {
  personnel: PersonnelPublic
  /** Version condensée pour les listes latérales. */
  compact?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const { src: photo, onError: onPhotoError } = usePhotoSrc(personnel.photoProfil)
  const { src: cover } = usePhotoSrc(personnel.photoCouverture)
  const fullName = personnelFullName(personnel)
  const role = personnelRoleLabel(personnel, t)
  const Icon = ROLE_ICON[personnel.typePersonnel] ?? Stethoscope
  const tone = ROLE_TONE[personnel.typePersonnel] ?? ROLE_TONE.INFIRMIER

  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-[#DCE6F0] bg-white shadow-[0_1px_2px_rgba(12,26,44,0.05)] transition duration-300 hover:-translate-y-1 hover:border-[#B9CCDD] hover:shadow-[0_22px_50px_-24px_rgba(12,26,44,0.45)] dark:border-white/10 dark:bg-[#0B1A33] dark:hover:border-white/20 ${className}`}
    >
      <div className={`relative ${compact ? 'h-16' : 'h-24'} overflow-hidden bg-gradient-to-br from-[#102237] via-[#1E3A5F] to-[#2F7D68]`}>
        {cover ? (
          <Image src={cover} alt="" fill unoptimized sizes="(max-width: 640px) 100vw, 360px" className="object-cover opacity-80 transition duration-500 group-hover:scale-105" />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'radial-gradient(circle at 18% 25%, rgba(255,255,255,.55) 0, transparent 42%), radial-gradient(circle at 82% 75%, rgba(52,211,153,.35) 0, transparent 45%)',
            }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#071225]/55 via-transparent to-transparent" aria-hidden="true" />
        <span className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] ${tone}`}>
          <Icon className="h-3 w-3" aria-hidden="true" />
          {t(`personnel.annuaire.types.${personnel.typePersonnel}`)}
        </span>
        {personnel.estEnLigne ? (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-2 py-1 text-[10px] font-bold text-[#14735A] shadow-sm backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            {t('personnel.annuaire.enLigne')}
          </span>
        ) : null}
      </div>

      <div className={`relative flex flex-1 flex-col ${compact ? 'px-3 pb-3' : 'px-4 pb-4'}`}>
        <div className="-mt-7 flex items-end justify-between gap-2">
          <div className={`${compact ? 'h-12 w-12' : 'h-14 w-14'} relative shrink-0 overflow-hidden rounded-2xl border-4 border-white bg-[#E7F7F0] text-lg font-black text-[#14735A] shadow-sm dark:border-[#0B1A33]`}>
            {photo ? (
              <Image src={photo} alt={fullName} fill unoptimized sizes="56px" className="object-cover" onError={onPhotoError} />
            ) : (
              <span className="flex h-full w-full items-center justify-center">{personnelInitials(personnel)}</span>
            )}
          </div>

          <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-[#F7FAFD] px-2 py-1 text-[11px] font-bold text-[#1E3A5F] ring-1 ring-inset ring-[#E1EAF3] dark:bg-white/5 dark:text-white dark:ring-white/10">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
            {personnel.totalAvis > 0 ? personnel.noteMoyenne.toFixed(1) : '—'}
            <span className="font-semibold text-[#6B7C93] dark:text-white/50">({personnel.totalAvis})</span>
          </span>
        </div>

        <div className="mt-2.5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className={`truncate font-display font-bold text-[#0F2C52] dark:text-white ${compact ? 'text-sm' : 'text-base'}`}>
              {fullName}
            </h3>
            {personnel.estValide ? (
              <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-label={t('personnel.profil.compteCertifie')} />
            ) : null}
          </div>
          <p className={`mt-0.5 line-clamp-2 font-semibold text-[#14735A] dark:text-emerald-300 ${compact ? 'text-[11px]' : 'text-xs'}`}>
            {role}
          </p>

          {personnel.etablissement ? (
            <p className="mt-2 flex items-center gap-1.5 truncate text-xs text-[#6B7C93] dark:text-white/55">
              <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {personnel.etablissement.nom}
            </p>
          ) : null}
          {personnel.etablissement?.ville ? (
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#8A9BAE] dark:text-white/40">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              {personnel.etablissement.ville}
            </p>
          ) : null}
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#EDF3F8] pt-3 dark:border-white/10">
          <span className="flex items-center gap-1.5">
            <Stars note={personnel.noteMoyenne} />
            <span className="text-[10px] font-semibold text-[#8A9BAE] dark:text-white/40">
              {personnel.totalAvis > 0
                ? t('personnel.annuaire.avis', { count: personnel.totalAvis })
                : t('personnel.profil.aucunAvis')}
            </span>
          </span>
          <Link
            href={`/personnel/${personnel.id}`}
            className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[#0F2C52] px-3 text-[11px] font-bold text-white transition hover:bg-[#1E3A5F] dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {t('personnel.annuaire.voirProfil')}
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  )
}
