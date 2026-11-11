'use client'

import { type ReactNode } from 'react'
import { ExternalLink, Megaphone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePhotoSrc } from '@/hooks/usePhotoSrc'
import { imgUrl } from '@/lib/config'
import type { AnnonceCategorie, AnnonceEtablissement } from '@/lib/personnelActivity'
import { ActivityImage, formatRelativeTime } from './ActivityPrimitives'
import styles from './PersonnelActivityFeed.module.css'

const CATEGORY_TONE: Record<AnnonceCategorie, string> = {
  information: styles.annonceInformation,
  urgence: styles.annonceUrgence,
  evenement: styles.annonceEvenement,
  recrutement: styles.annonceRecrutement,
  service: styles.annonceService,
  prevention: styles.annoncePrevention,
  offre_emploi: styles.annonceOffreEmploi,
  opportunite: styles.annonceOpportunite,
  campagne: styles.annonceCampagne,
  communique: styles.annonceCommunique,
  travaux: styles.annonceTravaux,
}

export default function EstablishmentAnnouncementCard({ annonce, actions }: { annonce: AnnonceEtablissement; actions?: ReactNode }) {
  const { t, i18n } = useTranslation()
  const { src: logo, onError } = usePhotoSrc(annonce.etablissement?.logoUrl)
  const centre = annonce.etablissement
  const nom = centre?.nom || t('personnel.profil.activite.annonceEtablissement', { defaultValue: 'Établissement de santé' })
  const date = new Date(annonce.createdAt)
  const validDate = !Number.isNaN(date.getTime())
  const expire = annonce.expireAt ? new Date(annonce.expireAt) : null
  const validExpire = expire !== null && !Number.isNaN(expire.getTime())
  const tone = CATEGORY_TONE[annonce.categorie] ?? CATEGORY_TONE.information

  return (
    <article id={`annonce-${annonce.id}`} className={`${styles.card} ${styles.announcement}`}>
      <div className={styles.announcementHead}>
        <span className={styles.announcementLogo}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo d'établissement téléversé, repli sur l'icône
            <img src={logo} alt="" loading="lazy" onError={onError} />
          ) : <Megaphone aria-hidden="true" />}
        </span>
        <div className={styles.grow}>
          <p className={styles.announcementKicker}>
            <Megaphone aria-hidden="true" />
            {t('personnel.profil.activite.annonceDe', { defaultValue: 'Annonce de {{nom}}', nom })}
          </p>
          <h3 className={styles.announcementTitle}>{annonce.titre}</h3>
          <div className={styles.announcementMeta}>
            <span className={`${styles.announcementTag} ${tone}`}>
              {t(`personnel.profil.activite.annonceCategories.${annonce.categorie}`, {
                defaultValue: annonce.categorie,
              })}
            </span>
            {validDate ? (
              <time dateTime={annonce.createdAt}>
                {formatRelativeTime(annonce.createdAt, i18n.language, t)}
              </time>
            ) : null}
            {validExpire ? (
              <span>
                {t('personnel.profil.activite.annonceJusquAu', {
                  date: new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : 'fr-FR', {
                    day: 'numeric',
                    month: 'long',
                  }).format(expire),
                  defaultValue: "Jusqu'au {{date}}",
                })}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <div className={styles.announcementBody}>
        <p className={styles.announcementContent}>{annonce.contenu}</p>
        {annonce.imageUrl ? (
          <ActivityImage
            key={annonce.imageUrl}
            src={imgUrl(annonce.imageUrl) ?? annonce.imageUrl}
            alt={t('personnel.profil.activite.annonceImage', { defaultValue: "Illustration de l'annonce" })}
          />
        ) : null}
        {annonce.lien ? (
          <a
            className={styles.announcementLink}
            href={annonce.lien}
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            <ExternalLink aria-hidden="true" />
            {t('personnel.profil.activite.annonceLien', { defaultValue: 'En savoir plus' })}
          </a>
        ) : null}
        {actions ? <div className={styles.announcementActions}>{actions}</div> : null}
      </div>
    </article>
  )
}
