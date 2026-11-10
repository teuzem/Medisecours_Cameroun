'use client'

import Image from 'next/image'
import Link from 'next/link'
import {
  Ambulance,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  FlaskConical,
  HeartPulse,
  Library,
  MapPin,
  Pill,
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
  AIDE_SOIGNANT: HeartPulse,
  PHARMACIEN: Pill,
  AMBULANCIER: Ambulance,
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
            value <= Math.round(note) ? 'fill-amber-400 text-amber-400' : 'text-[#D7DCE3] dark:text-white/20'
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
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-[#E1DCD0] bg-white shadow-[0_1px_2px_rgba(15,35,58,0.04)] transition duration-300 hover:-translate-y-0.5 hover:border-[#C9D2DE] hover:shadow-[0_22px_50px_-30px_rgba(15,35,58,0.45)] dark:border-white/10 dark:bg-[#0B1A33] dark:hover:border-white/20 ${className}`}
    >
      <div className={`relative ${compact ? 'h-14' : 'h-[76px]'} overflow-hidden bg-[#0B1A33]`}>
        {cover ? (
          <Image
            src={cover}
            alt=""
            fill
            unoptimized
            sizes="(max-width: 640px) 100vw, 360px"
            className="object-cover opacity-60 transition duration-500 group-hover:scale-[1.03] group-hover:opacity-70"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-[0.12]"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,.85) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.85) 1px, transparent 1px)',
              backgroundSize: '32px 32px',
            }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#07152A]/70 via-[#07152A]/10 to-transparent" aria-hidden="true" />

        <span className={`absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${tone}`}>
          <Icon className="h-3 w-3" aria-hidden="true" />
          {t(`personnel.annuaire.types.${personnel.typePersonnel}`)}
        </span>

        {personnel.estEnLigne ? (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2 py-1 text-[10px] font-semibold text-[#14735A] shadow-sm backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            {t('personnel.annuaire.enLigne')}
          </span>
        ) : null}
      </div>

      <div className={`relative flex flex-1 flex-col ${compact ? 'px-3 pb-3' : 'px-4 pb-4'}`}>
        <div className="-mt-7 flex items-end justify-between gap-2">
          <div
            className={`${
              compact ? 'h-12 w-12' : 'h-14 w-14'
            } relative shrink-0 overflow-hidden rounded-2xl border-[3px] border-white bg-[#E7F7F0] text-base font-bold text-[#14735A] shadow-[0_8px_20px_-12px_rgba(15,35,58,0.45)] dark:border-[#0B1A33]`}
          >
            {photo ? (
              <Image src={photo} alt={fullName} fill unoptimized sizes="56px" className="object-cover" onError={onPhotoError} />
            ) : (
              <span className="flex h-full w-full items-center justify-center">{personnelInitials(personnel)}</span>
            )}
          </div>

          <span className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E3A5F] dark:text-white/80">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
            {personnel.totalAvis > 0 ? personnel.noteMoyenne.toFixed(1) : '-'}
            <span className="font-normal text-[#8A97A8] dark:text-white/45">
              {personnel.totalAvis > 0
                ? t('personnel.annuaire.avis', { count: personnel.totalAvis })
                : t('personnel.annuaire.pasNote')}
            </span>
          </span>
        </div>

        <div className="mt-2.5 min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h3 className={`min-w-0 [overflow-wrap:anywhere] font-display font-bold text-primary-900 dark:text-white ${compact ? 'text-sm' : 'text-base'}`}>
              <Link
                href={`/personnel/${personnel.id}`}
                className="inline-flex min-h-11 items-center rounded-sm underline-offset-2 transition hover:text-primary-500 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-mint-300 dark:hover:text-mint-200"
                title={fullName}
              >
                {fullName}
              </Link>
            </h3>
            {personnel.estValide ? (
              <BadgeCheck
                className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-label={t('personnel.profil.compteCertifie')}
              />
            ) : null}
          </div>
          <p className={`mt-0.5 line-clamp-2 font-medium text-[#14735A] dark:text-emerald-300 ${compact ? 'text-[11px]' : 'text-[12px]'}`}>
            {role}
          </p>

          {personnel.etablissement ? (
            <p className="mt-2 flex items-center gap-1.5 truncate text-[11px] text-[#6B7C93] dark:text-white/55">
              <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {personnel.etablissement.nom}
            </p>
          ) : null}
          {personnel.etablissement?.ville ? (
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#8A97A8] dark:text-white/40">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              {personnel.etablissement.ville}
            </p>
          ) : null}
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#EEF1F4] pt-3 dark:border-white/10">
          <Stars note={personnel.noteMoyenne} />
          <Link
            href={`/personnel/${personnel.id}`}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E3A5F] underline-offset-2 transition hover:underline dark:text-emerald-300"
          >
            {t('personnel.annuaire.voirProfil')}
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  )
}
