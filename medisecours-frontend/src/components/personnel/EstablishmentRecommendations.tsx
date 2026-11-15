'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Hospital, Check, Plus, LoaderCircle } from 'lucide-react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { resolveImgPath } from '@/lib/config'
import { activityIdentity } from '@/lib/personnelActivity'
import styles from '@/components/layout/ProfessionalProfile.module.css'

type Follow = { suis: boolean; abonnes: number }
type Recommendation = { id: number; nom: string; ville: string | null; type: string; logoUrl: string | null; abonnes: number; raison: 'type' | 'ville' | 'format' | 'decouverte' }
const fetchData = async ([url]: readonly [string, string]) => (await api.get(url)).data

export function EstablishmentFollowButton({ id, onFollow }: { id: number; onFollow?: () => void }) {
  const { user, token, mounted, isAuthenticated } = useAuth()
  const { t } = useTranslation()
  const pathname = usePathname()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState(false)
  const { data, error, isLoading, mutate } = useSWR<Follow>(mounted ? [`/api/etablissements/${id}/suivi`, activityIdentity(user?.id ?? null, token)] as const : null, fetchData)

  async function toggle() {
    if (!isAuthenticated) { router.push(`/login?from=${encodeURIComponent(pathname)}`); return }
    if (!data || busy) return
    setBusy(true)
    setFailure(false)
    try {
      const response = await api.request<Follow>({ url: `/api/etablissements/${id}/suivi`, method: data.suis ? 'DELETE' : 'PUT' })
      await mutate(response.data, { revalidate: false })
      onFollow?.()
    } catch { setFailure(true) }
    finally { setBusy(false) }
  }

  if (error) return <button type="button" className={styles.follow} onClick={() => void mutate().catch(() => undefined)}>{t('personnel.social.retry')}</button>
  return <div className={styles.followGroup}>
    <button type="button" className={styles.follow} disabled={!mounted || busy || (isAuthenticated && (isLoading || !data))} aria-pressed={data?.suis ?? false} onClick={() => void toggle()}>
      {busy ? <LoaderCircle size={16} aria-hidden="true" /> : data?.suis ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
      {data?.suis ? t('personnel.social.following') : t('personnel.social.follow')}
    </button>
    {failure && <span role="alert" className={styles.followError}>{t('personnel.social.followError')}</span>}
  </div>
}

export default function EstablishmentRecommendations({ exclude = 0 }: { exclude?: number }) {
  const { user, token, isAuthenticated, mounted } = useAuth()
  const { t } = useTranslation()
  const [personalized, setPersonalized] = useState(true)
  const { data, error, isLoading, mutate } = useSWR<{ items: Recommendation[] }>(mounted ? [`/api/etablissements/recommandations?exclude=${exclude}&personnalise=${personalized ? 1 : 0}`, activityIdentity(user?.id ?? null, token)] as const : null, fetchData)

  return <section className={`${styles.card} ${styles.recommendations}`} aria-label={t('personnel.social.recommendations')}>
    <h2>{t('personnel.social.recommendations')}</h2>
    <p className={styles.recommendationIntro}>{t('personnel.social.intro')}</p>
    {isAuthenticated && <details className={styles.explanation}>
      <summary>{t('personnel.social.why')}</summary>
      <p>{t('personnel.social.explanation')}</p>
      <label><input type="checkbox" checked={personalized} onChange={(event) => setPersonalized(event.target.checked)} />{t('personnel.social.personalized')}</label>
    </details>}
    {isLoading && <p role="status" className={styles.recommendationIntro}>{t('personnel.social.loading')}</p>}
    {error ? <div role="alert"><p>{t('personnel.social.loadError')}</p><button type="button" className={styles.follow} onClick={() => void mutate().catch(() => undefined)}>{t('personnel.social.retry')}</button></div> : data?.items.length === 0 ? <p className={styles.recommendationIntro}>{t('personnel.social.empty')}</p> : <ul>
      {data?.items.map((centre) => <li key={centre.id} className={styles.recommendation}>
        <Link href={`/etablissements/${centre.id}`} className={styles.recommendationLogo} aria-label={centre.nom}>
          {centre.logoUrl ? <img src={resolveImgPath(centre.logoUrl)} alt="" loading="lazy" /> : <Hospital size={24} aria-hidden="true" />}
        </Link>
        <div className={styles.recommendationBody}>
          <Link href={`/etablissements/${centre.id}`} className={styles.recommendationName}>{centre.nom}</Link>
          {centre.ville && <p>{centre.ville}</p>}
          <p>{t(`personnel.social.reasons.${centre.raison}`)}</p>
          <EstablishmentFollowButton id={centre.id} onFollow={() => void mutate().catch(() => undefined)} />
        </div>
      </li>)}
    </ul>}
    <Link className={styles.explore} href="/carte">{t('personnel.social.explore')}</Link>
  </section>
}
