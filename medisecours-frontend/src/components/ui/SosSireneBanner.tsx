'use client'

import { BellRing, Siren, Volume2, VolumeX, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface SosSireneBannerProps {
  alerte: {
    id?: number
    type?: string
    statut?: string
    sireneActive?: boolean
    description?: string | null
    nom?: string | null
    verifiePar?: string | null
    prisEnChargePar?: string | null
  } | null
  sireneActivee: boolean
  couperSirene: () => void
  audioUnlocked?: boolean
  onUnlockAudio?: () => void
  dismiss: () => void
}

/**
 * Bannière globale d'alerte SOS - rendue par NotificationContext.
 *  - sirène active (urgence confirmée) → bandeau rouge plein écran sonore ;
 *  - simple création → bandeau ambre discret avec bip sonore unique.
 * Réservée aux postes de l'établissement : le routage WebSocket n'envoie
 * ces événements qu'à l'équipe ciblée.
 */
export default function SosSireneBanner({ alerte, sireneActivee, couperSirene, audioUnlocked, onUnlockAudio, dismiss }: SosSireneBannerProps) {
  const { t } = useTranslation()

  if (!sireneActivee && !alerte) return null

  const enSirene = sireneActivee
  const titre = enSirene ? t('sos.banniereSirene') : t('sos.banniereNouvelle')
  const desc = enSirene
    ? alerte?.description || t('sos.banniereSireneDesc')
    : alerte?.description || t('sos.banniereNouvelleDesc')

  const fermer = () => {
    couperSirene()
    dismiss()
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`fixed inset-x-0 top-0 z-[3000] pt-[env(safe-area-inset-top,0px)] ${
        enSirene
          ? 'bg-red-600 text-white'
          : 'bg-amber-600 text-white'
      }`}
    >
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:px-6">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 ${enSirene ? 'animate-pulse' : ''}`}
        >
          {enSirene ? <Siren className="h-5 w-5" /> : <BellRing className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" title={titre}>{titre}</p>
          <p className="truncate text-xs font-medium text-white/85" title={desc}>{desc}</p>
        </div>
        {enSirene && audioUnlocked === false && (
          <button type="button" onClick={onUnlockAudio}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50">
            <Volume2 className="h-3.5 w-3.5" />
            {t('sos.activerSon')}
          </button>
        )}
        {enSirene && (
          <button
            type="button"
            onClick={couperSirene}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50"
          >
            <VolumeX className="h-3.5 w-3.5" />
            {t('sos.couperSon')}
          </button>
        )}
        <button
          type="button"
          onClick={fermer}
          aria-label={t('sos.fermerBanniere')}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
