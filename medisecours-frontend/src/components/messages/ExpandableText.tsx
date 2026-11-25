'use client'

/** Texte long tronqué par paliers, avec « Voir plus » successifs. */

import { useTranslation } from 'react-i18next'
import MentionText from './MentionText'
import styles from './WhatsAppChat.module.css'

export default function ExpandableText({ text, mentions = [], chunk = 420, className, expanded, limit, onMore, detectMentions, query }: {
  text: string
  mentions?: string[]
  chunk?: number
  className?: string
  expanded?: boolean
  /** Longueur affichée, possédée par le parent pour survivre aux rerenders. */
  limit?: number
  onMore?: (next: number) => void
  detectMentions?: boolean
  query?: string
}) {
  const { t } = useTranslation()
  const current = expanded ? text.length : (limit ?? chunk)
  const hasMore = text.length > current
  const shown = hasMore ? text.slice(0, current) : text

  const showMore = () => {
    const target = current + chunk
    if (target >= text.length) onMore?.(text.length)
    else {
      const space = text.lastIndexOf(' ', target)
      onMore?.(space > current ? space : target)
    }
  }

  return (
    <div className={className} style={{ whiteSpace: 'pre-wrap' }}>
      <MentionText text={shown} mentions={mentions} detect={detectMentions} query={query} />
      {hasMore && (
        <>
          {' … '}
          <button onClick={showMore} className={styles.seeMore}>{t('messaging.seeMore', 'Voir plus')}</button>
        </>
      )}
    </div>
  )
}
