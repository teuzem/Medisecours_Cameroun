'use client'

import { useTranslation } from 'react-i18next'

import { useAuth } from '../../../hooks/useAuth'
import { usePersonnelMoi } from '../../../hooks/useTypePersonnel'
import { resolveImgPath } from '../../../lib/config'
import ProfileCoverCard from '../../../components/settings/ProfileCoverCard'

/**
 * Photo de couverture du profil public du personnel (page de profil
 * professionnelle). Délégué à la carte partagée ProfileCoverCard.
 */
export default function PersonnelCouverture() {
  const { t } = useTranslation()
  const { user, isPersonnel } = useAuth()
  const moi = usePersonnelMoi(Boolean(isPersonnel))

  const prenom = (user?.prenom as string | undefined) ?? ''
  const nom = (user?.nom as string | undefined) ?? ''
  const name = `${prenom} ${nom}`.trim() || t('common.cover.title')
  const fonction = (moi?.fonction ?? '').trim()
  const typeLabel = moi?.typePersonnel ? t(`personnel.annuaire.types.${moi.typePersonnel}`) : ''
  const roleLine = fonction || typeLabel || null
  const initials = `${prenom.charAt(0)}${nom.charAt(0)}`.toUpperCase()
  const photo = (user as any)?.photoProfil as string | undefined

  return (
    <ProfileCoverCard
      name={name}
      roleLine={roleLine}
      verified={moi?.statutValidation === 'VALIDE'}
      avatarUrl={photo ? resolveImgPath(photo) : null}
      initials={initials}
      profileHref={(user as any)?.id ? `/personnel/${(user as any).id}` : null}
    />
  )
}
