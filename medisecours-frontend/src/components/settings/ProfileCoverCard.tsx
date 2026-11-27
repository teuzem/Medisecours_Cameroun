'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import {
  BadgeCheck,
  ExternalLink,
  Image as ImageIcon,
  ImageUp,
  Loader2,
  Trash2,
} from 'lucide-react'

import api from '../../api/axios'
import { useAuth } from '../../hooks/useAuth'
import { resolveImgPath } from '../../lib/config'
import { useToast } from '../ui/Toast'
import { apiErrorMessage } from '../../lib/apiError'
import MediaCropModal from '../forms/MediaCropModal'
import VerifiedMark from '../ui/VerifiedMark'

export type ProfileCoverCardProps = {
  /** Nom affiché dans le bandeau (Dr. X Y / Nom Prénom). */
  name: string
  /** Ligne de rôle (spécialité, fonction, type de poste). */
  roleLine?: string | null
  /** Badge de profil vérifié/certifié. */
  verified?: boolean
  /** Avatar superposé (chemin API ou URL absolue). */
  avatarUrl?: string | null
  /** Initiales de repli si aucun avatar. */
  initials?: string
  /** Lien « Voir mon profil public ». */
  profileHref?: string | null
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 5 * 1024 * 1024

/**
 * Section « Photo de couverture » des profils professionnels (personnel de
 * santé, médecins). Aperçu panoramique soigné, avatar superposé, état vide
 * élégant et actions claires, dimensions et formats guidés.
 */
export default function ProfileCoverCard({
  name,
  roleLine,
  verified = false,
  avatarUrl,
  initials = '',
  profileHref,
}: ProfileCoverCardProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const { user, updateUser } = useAuth()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [cropFile, setCropFile] = useState<File | null>(null)

  const couverture = (user as any)?.photoCouverture as string | undefined
  const url = couverture ? resolveImgPath(couverture) : null

  const selectFile = (file: File | undefined) => {
    if (!file) return
    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast.error(t('common.cover.formatError'))
      return
    }
    if (file.size > MAX_BYTES) {
      toast.error(t('common.cover.sizeError'))
      return
    }
    setCropFile(file)
  }

  const uploadCropped = async (file: File) => {
    setCropFile(null)
    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast.error(t('common.cover.formatError'))
      return
    }
    if (file.size > MAX_BYTES) {
      toast.error(t('common.cover.sizeError'))
      return
    }

    setBusy(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const { data } = await api.post('/api/profile/couverture', form)
      updateUser({ ...user, photoCouverture: data.photoCouverture })
      toast.success(t('common.cover.saved'))
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('common.cover.failed')))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      // Suppression réelle côté serveur : sinon la couverture réapparaît au
      // prochain chargement de la page.
      await api.delete('/api/profile/couverture')
      updateUser({ ...user, photoCouverture: null })
      toast.success(t('common.cover.removed'))
    } catch (error: any) {
      toast.error(apiErrorMessage(error, t('common.cover.failed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-labelledby="profile-cover-title"
      className="overflow-hidden rounded-2xl border border-[#E4E1D8] bg-white shadow-sm transition-shadow dark:border-white/10 dark:bg-[#0B1A33]"
    >
      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EDEAE0] px-5 py-4 dark:border-white/5 sm:px-6">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#1E3A5F]/[0.07] text-[#1E3A5F] dark:bg-white/5 dark:text-mint-300">
            <ImageIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="profile-cover-title" className="font-display text-base font-semibold text-[#0F2C52] dark:text-white">
              {t('common.cover.title')}
            </h2>
            <p className="mt-0.5 max-w-lg text-xs leading-5 text-[#6B7789] dark:text-white/55">
              {t('common.cover.subtitle')}
            </p>
          </div>
        </div>
        {url ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-mint-200 bg-mint-50 px-3 py-1 text-[11px] font-semibold text-mint-700 dark:border-mint-500/20 dark:bg-mint-500/10 dark:text-mint-300">
            <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t('common.cover.publicBadge')}
          </span>
        ) : null}
      </div>

      {/* Aperçu panoramique */}
      <div className="p-4 sm:p-5">
        <div className="relative overflow-hidden rounded-xl shadow-inner ring-1 ring-inset ring-black/10 dark:ring-white/10">
          <div className="relative aspect-[16/8] w-full sm:aspect-[21/8]">
            {url ? (
              <>
                <Image
                  src={url}
                  alt={t('common.cover.previewAlt')}
                  fill
                  unoptimized
                  sizes="(min-width: 1024px) 900px, 100vw"
                  className="object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#081A2E]/85 via-[#081A2E]/25 to-transparent"
                />
              </>
            ) : (
              <div
                className="absolute inset-0 overflow-hidden bg-gradient-to-br from-[#16324F] via-[#1E3A5F] to-[#0B2440]"
                aria-hidden="true"
              >
                {/* Halos lumineux subtils pour donner du relief à l'état vide */}
                <div className="absolute -left-20 -top-24 h-64 w-64 rounded-full bg-mint-400/20 blur-3xl" />
                <div className="absolute right-[-4rem] top-1/3 h-56 w-56 rounded-full bg-sky-400/15 blur-3xl" />
                <div className="absolute bottom-[-3rem] left-1/3 h-52 w-52 rounded-full bg-emerald-300/10 blur-3xl" />
                <div className="absolute inset-0 grid place-items-center px-4">
                  <div className="text-center">
                    <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-white/15 bg-white/10 shadow-lg backdrop-blur-sm">
                      <ImageIcon className="h-6 w-6 text-white/80" />
                    </div>
                    <p className="mt-3 font-display text-sm font-semibold text-white">
                      {t('common.cover.emptyTitle')}
                    </p>
                    <p className="mx-auto mt-1 max-w-xs text-[11px] leading-4 text-white/60">
                      {t('common.cover.emptyHint')}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Identité superposée */}
            <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-3 sm:gap-4 sm:p-5">
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-white/90 bg-[#1E3A5F] shadow-xl ring-4 ring-black/10 sm:h-20 sm:w-20">
                {avatarUrl ? (
                  <Image
                    src={avatarUrl}
                    alt=""
                    fill
                    unoptimized
                    sizes="80px"
                    className="object-cover"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center font-display text-base font-bold text-white sm:text-xl">
                    {initials}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1 pb-0.5">
                <p className="flex items-center gap-1.5 font-display text-sm font-semibold leading-tight text-white drop-shadow-sm sm:text-base">
                  <span className="truncate">{name}</span>
                  {verified ? (
                    <VerifiedMark className="ml-1 inline-block h-4 w-4 shrink-0 align-[-0.1em] sm:h-5 sm:w-5" />
                  ) : null}
                </p>
                {roleLine ? (
                  <p className="mt-0.5 truncate text-[10px] font-medium text-white/85 sm:text-xs">
                    {roleLine}
                  </p>
                ) : null}
              </div>
              {url ? (
                <span className="mb-0.5 hidden shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-black/35 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-sm md:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-mint-400" />
                  {t('common.cover.activeBadge')}
                </span>
              ) : null}
            </div>

            {busy ? (
              <div className="absolute inset-0 grid place-items-center bg-[#081A2E]/55 backdrop-blur-[2px]">
                <Loader2 className="h-7 w-7 animate-spin text-white" aria-hidden="true" />
              </div>
            ) : null}
          </div>
        </div>

        {/* Actions */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              selectFile(event.target.files?.[0])
              event.target.value = ''
            }}
          />
          <MediaCropModal
            file={cropFile}
            variant="cover"
            onCancel={() => setCropFile(null)}
            onApply={(file) => void uploadCropped(file)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#1E3A5F] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[#16304D] disabled:opacity-60 dark:bg-mint-600 dark:hover:bg-mint-500"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ImageUp className="h-4 w-4" aria-hidden="true" />
            )}
            {url ? t('common.cover.change') : t('common.cover.choose')}
          </button>

          {profileHref ? (
            <Link
              href={profileHref}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#D8D2C5] bg-white px-4 text-xs font-semibold text-[#33475B] transition hover:border-[#B9C4CF] hover:bg-[#F8F7F2] dark:border-white/15 dark:bg-transparent dark:text-white/80 dark:hover:bg-white/5"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {t('common.cover.viewProfile')}
            </Link>
          ) : null}

          {url ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void remove()}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-xs font-semibold text-red-700 transition hover:border-red-300 hover:bg-red-50 disabled:opacity-60 dark:border-red-500/25 dark:bg-transparent dark:text-red-300 dark:hover:bg-red-500/10"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('common.cover.remove')}
            </button>
          ) : null}
        </div>

        <p className="mt-2.5 text-[11px] leading-4 text-[#8A94A6] dark:text-white/40">
          {t('common.cover.hint')}
        </p>
      </div>
    </section>
  )
}
