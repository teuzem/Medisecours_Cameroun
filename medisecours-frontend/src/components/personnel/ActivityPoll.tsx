'use client'

import { useRef, useState } from 'react'
import { Check, LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'
import {
  activityError,
  withActivityLock,
  type PersonnelPublication,
  type SondageResultat,
} from '@/lib/personnelActivity'
import styles from './PersonnelActivityFeed.module.css'

type VoteResponse = { sondage: SondageResultat }

export default function ActivityPoll({
  publication,
  authenticated,
  onPatch,
}: {
  publication: PersonnelPublication
  authenticated: boolean
  onPatch: (id: number, patch: Partial<PersonnelPublication>) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const locks = useRef(new Set<string>())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sondage = publication.sondage

  if (!sondage || sondage.options.length < 2) return null

  const total = sondage.totalVotes
  const selected = sondage.monOption

  function vote(index: number, remove = false) {
    if (!authenticated) {
      toast.info(t('personnel.profil.activite.connectezPourInteragir'))
      return
    }
    if (!remove && selected === index) return
    setError('')
    void withActivityLock(locks.current, 'vote', async () => {
      setBusy(true)
      try {
        const { data } = remove
          ? await api.delete<VoteResponse>(`/api/publications/${publication.id}/sondage/vote`)
          : await api.post<VoteResponse>(`/api/publications/${publication.id}/sondage/vote`, { option: index })
        onPatch(publication.id, { sondage: data.sondage })
      } catch (err) {
        setError(activityError(err, t('personnel.profil.activite.impossible')))
      } finally {
        setBusy(false)
      }
    })
  }

  return (
    <div className={styles.sondage} role="group" aria-label={t('personnel.profil.activite.sondageTitre', { defaultValue: 'Sondage' })}>
      <div className={styles.sondageOptions}>
        {sondage.options.map((option) => {
          const active = selected === option.index
          return (
            <button
              key={option.index}
              type="button"
              className={`${styles.sondageOption} ${active ? styles.sondageOptionActive : ''}`}
              aria-pressed={active}
              disabled={busy}
              onClick={() => vote(option.index)}
            >
              {total > 0 ? (
                <span className={styles.sondageBar} style={{ width: `${option.pourcentage}%` }} aria-hidden="true" />
              ) : null}
              <span className={styles.sondageLabel}>
                {active ? <Check aria-hidden="true" /> : null}
                {option.label}
              </span>
              {total > 0 ? <span className={styles.sondageScore}>{option.pourcentage}%</span> : null}
            </button>
          )
        })}
      </div>
      <div className={styles.sondageFoot}>
        <span>
          {t('personnel.profil.activite.sondageTotal', { count: total, defaultValue: '{{count}} vote(s)' })}
        </span>
        {selected !== null ? (
          <button type="button" className={styles.textButton} disabled={busy} onClick={() => vote(selected, true)}>
            {t('personnel.profil.activite.sondageRetirer', { defaultValue: 'Retirer mon vote' })}
          </button>
        ) : null}
        {busy ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : null}
      </div>
      {error ? <p className={styles.notice} role="alert">{error}</p> : null}
    </div>
  )
}
