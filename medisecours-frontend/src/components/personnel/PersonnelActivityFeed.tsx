'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, LoaderCircle, Radio } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import useSWRInfinite from 'swr/infinite'

import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { useWebSocket, useWsStatus } from '@/hooks/useWebSocket'
import {
  activityIdentity,
  activityPageKey,
  annonceActive,
  etablissementActivityPageKey,
  insertPublication,
  patchPublicationPages,
  PERSONNEL_PUBLICATION_TYPES,
  PUBLICATION_TYPES,
  uniqueActivityItems,
  type ActivityKey,
  type AnnonceEtablissement,
  type AnnoncesResponse,
  type PersonnelPublication,
  type PublicationsPage,
  type PublicationType,
} from '@/lib/personnelActivity'
import ActivityComposer from './ActivityComposer'
import ActivityPost from './ActivityPost'
import EstablishmentAnnouncementCard from './EstablishmentAnnouncementCard'
import { ActivityLoadError } from './ActivityPrimitives'
import styles from './PersonnelActivityFeed.module.css'

type FeedFilter = 'tous' | PublicationType
type FeedSort = 'recent' | 'populaire'

type FeedEntry =
  | { kind: 'publication'; key: string; at: string; publication: PersonnelPublication }
  | { kind: 'annonce'; key: string; at: string; annonce: AnnonceEtablissement }

async function fetchAnnonces(url: string): Promise<AnnoncesResponse> {
  const response = await api.get<AnnoncesResponse>(url)
  return {
    items: Array.isArray(response.data?.items) ? response.data.items : [],
    peutGerer: Boolean(response.data?.peutGerer),
  }
}

const engagement = (publication: PersonnelPublication) =>
  (publication.nbJaime ?? 0) + (publication.nbCommentaires ?? 0) * 2 + (publication.nbPartages ?? 0) * 3

async function fetchPublications(key: ActivityKey): Promise<PublicationsPage> {
  const response = await api.get<PublicationsPage>(key[3])
  const items = Array.isArray(response.data?.items) ? response.data.items : []
  return {
    items,
    total: Number(response.data?.total ?? items.length),
    page: Number(response.data?.page ?? 1),
    limit: Number(response.data?.limit ?? 8),
    peutPublier: response.data?.peutPublier === true,
    peutPublierAuNom: response.data?.peutPublierAuNom === true,
  }
}

export default function PersonnelActivityFeed({
  personnelId,
  personnelName,
  personnelRole,
  personnelPhoto,
  canPublish,
  etablissementId,
  mode = 'personnel',
}: {
  personnelId: string
  personnelName: string
  personnelRole: string
  personnelPhoto: string | null
  canPublish: boolean
  etablissementId?: number | null
  mode?: 'personnel' | 'medecin' | 'etablissement'
}) {
  const { t } = useTranslation()
  const { user, token, isAuthenticated, mounted } = useAuth()
  const wsConnected = useWsStatus()
  const [filtre, setFiltre] = useState<FeedFilter>('tous')
  const [tri, setTri] = useState<FeedSort>('recent')
  const [revision, setRevision] = useState(0)
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const identity = activityIdentity(user?.id ?? null, token)
  const establishmentMode = mode === 'etablissement'
  const availableTypes = establishmentMode ? PUBLICATION_TYPES : PERSONNEL_PUBLICATION_TYPES

  const { data, error, isLoading, isValidating, size, setSize, mutate } = useSWRInfinite<PublicationsPage>(
    (index, previous) => establishmentMode
      ? etablissementActivityPageKey(Number(personnelId), identity, index, previous)
      : activityPageKey(personnelId, identity, index, previous, undefined, mode === 'medecin' ? 'medecin' : 'personnel'),
    fetchPublications,
    {
      revalidateFirstPage: true,
      revalidateOnFocus: true,
      refreshInterval: 45000,
    },
  )

  const { data: annoncesData, mutate: mutateAnnonces } = useSWR<AnnoncesResponse>(
    !establishmentMode && etablissementId ? `/api/etablissements/${etablissementId}/annonces?limit=6` : null,
    fetchAnnonces,
    { revalidateOnFocus: true, refreshInterval: 60000 },
  )

  const pages = useMemo(() => data ?? [], [data])
  const items = useMemo(() => uniqueActivityItems(pages.flatMap((page) => page.items)), [pages])
  const annonces = useMemo(
    () => (establishmentMode ? [] : (annoncesData?.items ?? []).filter(annonceActive)),
    [annoncesData, establishmentMode],
  )
  const total = pages[0]?.total ?? 0
  const last = pages[pages.length - 1]
  const hasMore = Boolean(last?.items.length && last.page * last.limit < (last.total ?? 0))

  const refresh = useCallback(() => {
    setRevision((current) => current + 1)
    void mutate().catch(() => undefined)
  }, [mutate])

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current)
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null
      setRevision((current) => current + 1)
      void mutate().catch(() => undefined)
    }, 700)
  }, [mutate])

  useEffect(() => () => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current)
  }, [])

  useWebSocket(user?.id ?? '', token, {
    onConnected: scheduleRefresh,
    onPersonnelActivite: (event) => {
      if (!establishmentMode && event.personnelId === personnelId) scheduleRefresh()
    },
    onEtablissementPublication: (event) => {
      if (establishmentMode && Number(event?.centreId) === Number(personnelId)) scheduleRefresh()
    },
    onEtablissementAnnonce: (event) => {
      if (!establishmentMode && etablissementId && Number(event?.centreId) === etablissementId) {
        void mutateAnnonces().catch(() => undefined)
      }
    },
  })

  const patch = useCallback((id: number, value: Partial<PersonnelPublication>) => {
    void mutate((current) => patchPublicationPages(current as PublicationsPage[] | undefined, id, value), {
      revalidate: false,
    }).catch(() => undefined)
  }, [mutate])

  const removePublication = useCallback((id: number) => {
    void mutate((current) => current?.map((page) => ({
      ...page,
      total: Math.max(0, page.total - (page.items.some((item) => item.id === id) ? 1 : 0)),
      items: page.items.filter((item) => item.id !== id),
    })), { revalidate: false }).catch(() => undefined)
  }, [mutate])

  const updateCommentCount = useCallback((id: number, count: number) => {
    const publication = items.find((item) => item.id === id)
    if (publication && publication.nbCommentaires !== count) patch(id, { nbCommentaires: count })
  }, [items, patch])

  const handlePublished = useCallback((publication: PersonnelPublication) => {
    void mutate((current) => insertPublication(current as PublicationsPage[] | undefined, publication), {
      revalidate: false,
    }).catch(() => undefined)
  }, [mutate])

  const loadMore = useCallback(() => {
    void setSize(size + 1).catch(() => undefined)
  }, [setSize, size])

  const counts = useMemo(() => {
    const base = { tous: items.length } as Record<FeedFilter, number>
    for (const type of availableTypes) base[type] = 0
    for (const item of items) {
      const type = item.type ?? 'actualite'
      base[type] = (base[type] ?? 0) + 1
    }
    return base
  }, [items, availableTypes])

  const displayed = useMemo(() => {
    const filtered = filtre === 'tous' ? items : items.filter((item) => (item.type ?? 'actualite') === filtre)
    if (tri === 'populaire') return [...filtered].sort((a, b) => engagement(b) - engagement(a))
    return filtered
  }, [items, filtre, tri])

  const entries = useMemo<FeedEntry[]>(() => {
    const publications: FeedEntry[] = displayed.map((publication) => ({
      kind: 'publication',
      key: `publication-${publication.id}`,
      at: publication.createdAt,
      publication,
    }))
    if (filtre !== 'tous' || tri !== 'recent') return publications

    const annoncesEntries: FeedEntry[] = annonces.map((annonce) => ({
      kind: 'annonce',
      key: `annonce-${annonce.id}`,
      at: annonce.createdAt,
      annonce,
    }))

    return [...publications, ...annoncesEntries].sort(
      (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
    )
  }, [displayed, annonces, filtre, tri])

  const showError = Boolean(error) && items.length === 0
  const showToolbar = items.length > 0 || filtre !== 'tous'
  const canCompose = mounted && isAuthenticated && !error && pages[0]?.peutPublier === true && (establishmentMode || canPublish)
  const composeAsEstablishment = establishmentMode && pages[0]?.peutPublierAuNom === true
  const basePath = establishmentMode ? `/etablissements/${personnelId}` : `/${mode === 'medecin' ? 'medecins' : 'personnel'}/${personnelId}`

  return (
    <section id="activite" className={styles.feed}>
      <header className={styles.header}>
        <div>
          <h2 className={styles.headerTitle}>
            {t('personnel.profil.activite.filTitre', { defaultValue: "Fil d'activité" })}
          </h2>
          <p className={styles.headerIntro}>
            {establishmentMode
              ? t('personnel.profil.activite.filIntroEtablissement', {
                defaultValue: 'Actualités, services et temps forts partagés par cet établissement.',
              })
              : t('personnel.profil.activite.filIntro', {
                defaultValue: 'Actualités, conseils et temps forts partagés par ce professionnel.',
              })}
          </p>
        </div>
        <span className={`${styles.livePill} ${wsConnected && isAuthenticated ? '' : styles.livePillIdle}`}>
          <span className={`${styles.liveDot} ${wsConnected && isAuthenticated ? styles.liveDotPulse : ''}`} aria-hidden="true" />
          {wsConnected && isAuthenticated
            ? t('personnel.profil.activite.enDirect')
            : t('personnel.profil.activite.horsLigne', { defaultValue: 'Mise à jour automatique' })}
        </span>
      </header>

      {canCompose && mounted ? (
        <ActivityComposer
          key={`${personnelId}:${identity}:${composeAsEstablishment}`}
          endpoint={establishmentMode
            ? `/api/etablissements/${personnelId}/publications`
            : `/api/${mode === 'medecin' ? 'medecins-publics' : 'personnels-publics'}/${personnelId}/publications`}
          name={personnelName || t('personnel.profil.activite.utilisateur')}
          photo={personnelPhoto}
          etablissementNom={composeAsEstablishment ? personnelName : undefined}
          types={composeAsEstablishment ? PUBLICATION_TYPES : PERSONNEL_PUBLICATION_TYPES}
          onPublished={handlePublished}
        />
      ) : null}

      {showToolbar ? (
        <div className={styles.toolbar}>
          <div className={styles.filterGroup} role="group" aria-label={t('personnel.profil.activite.filtreLabel', { defaultValue: 'Filtrer par type' })}>
            <button
              type="button"
              className={`${styles.chip} ${filtre === 'tous' ? styles.chipActive : ''}`}
              aria-pressed={filtre === 'tous'}
              onClick={() => setFiltre('tous')}
            >
              {t('personnel.profil.activite.filtres.tous', { defaultValue: 'Tout' })}
              <span className={styles.chipCount}>{counts.tous}</span>
            </button>
            {availableTypes.map((type) => (
              <button
                key={type}
                type="button"
                className={`${styles.chip} ${filtre === type ? styles.chipActive : ''}`}
                aria-pressed={filtre === type}
                onClick={() => setFiltre(type)}
              >
                {t(`personnel.profil.activite.types.${type}`)}
                <span className={styles.chipCount}>{counts[type]}</span>
              </button>
            ))}
          </div>
          <div className={styles.filterGroup} role="group" aria-label={t('personnel.profil.activite.triLabel', { defaultValue: 'Trier les publications' })}>
            <button
              type="button"
              className={`${styles.chip} ${tri === 'recent' ? styles.chipActive : ''}`}
              aria-pressed={tri === 'recent'}
              onClick={() => setTri('recent')}
            >
              {t('personnel.profil.activite.triRecent', { defaultValue: 'Récent' })}
            </button>
            <button
              type="button"
              className={`${styles.chip} ${tri === 'populaire' ? styles.chipActive : ''}`}
              aria-pressed={tri === 'populaire'}
              onClick={() => setTri('populaire')}
            >
              {t('personnel.profil.activite.triPopulaire', { defaultValue: 'Populaire' })}
            </button>
          </div>
        </div>
      ) : null}

      {isLoading && items.length === 0 ? (
        <div role="status" aria-label={t('personnel.profil.activite.chargement')}>
          {[0, 1].map((index) => (
            <div key={index} className={`${styles.card} ${styles.skeletonCard}`}>
              <div className={styles.row}>
                <span className={`${styles.avatar} ${styles.skeleton}`} aria-hidden="true" />
                <div className={styles.grow}>
                  <span className={`${styles.skeleton} ${styles.skeletonLine}`} style={{ width: '40%' }} aria-hidden="true" />
                  <span className={`${styles.skeleton} ${styles.skeletonLine}`} style={{ width: '24%' }} aria-hidden="true" />
                </div>
              </div>
              <span className={`${styles.skeleton} ${styles.skeletonBlock}`} aria-hidden="true" />
            </div>
          ))}
        </div>
      ) : null}

      {showError ? <ActivityLoadError retry={refresh} /> : null}

      {!isLoading && entries.length === 0 && !showError ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden="true"><Radio /></span>
          <p className={styles.emptyTitle}>
            {items.length === 0
              ? t('personnel.profil.activite.videTitre')
              : t('personnel.profil.activite.filtreVideTitre', { defaultValue: 'Aucune publication de ce type' })}
          </p>
          <p>
            {items.length === 0
              ? canPublish
                ? t('personnel.profil.activite.videProprietaire')
                : t('personnel.profil.activite.videTexte')
              : t('personnel.profil.activite.filtreVideTexte', { defaultValue: 'Essayez un autre filtre pour découvrir les autres publications.' })}
          </p>
        </div>
      ) : null}

      <div>
        {entries.map((entry) => entry.kind === 'annonce' ? (
          <EstablishmentAnnouncementCard key={entry.key} annonce={entry.annonce} />
        ) : (
          <ActivityPost
            key={entry.key}
            publication={entry.publication}
            personnelId={personnelId}
            basePath={basePath}
            name={personnelName}
            role={personnelRole}
            photo={personnelPhoto}
            identity={identity}
            authenticated={isAuthenticated}
            revision={revision}
            onChanged={refresh}
            onPatch={patch}
            onDeleted={removePublication}
            onCount={updateCommentCount}
          />
        ))}
      </div>

      {hasMore ? (
        <div className={styles.pagination}>
          <button type="button" className={styles.button} disabled={isValidating} onClick={loadMore}>
            {isValidating ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : null}
            {t('personnel.profil.activite.chargerPlus')}
          </button>
        </div>
      ) : null}

      {error && items.length > 0 ? (
        <div className={styles.notice} role="status">
          <p>{t('personnel.profil.activite.erreurActualisation', { defaultValue: 'Le fil n’a pas pu être actualisé. Les publications affichées restent disponibles.' })}</p>
          <button type="button" className={styles.button} onClick={refresh}>
            <AlertCircle aria-hidden="true" />
            {t('personnel.profil.activite.reessayer')}
          </button>
        </div>
      ) : null}

      {items.length > 0 ? (
        <p className={styles.total}>
          {t('personnel.profil.activite.totalPublications', {
            count: total,
            defaultValue: '{{count}} publication(s) au total',
          })}
        </p>
      ) : null}
    </section>
  )
}
