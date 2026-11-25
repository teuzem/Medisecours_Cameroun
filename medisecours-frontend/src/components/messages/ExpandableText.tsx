'use client'

/** Texte long tronqué par paliers, avec « Voir plus » successifs. */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import MentionText from './MentionText'
import styles from './WhatsAppChat.module.css'

export default function ExpandableText({ text, mentions = [], chunk = 420, className, expanded }: {
  text: string
  mentions?: string[]
  chunk?: number
  className?: string
  expanded?: boolean
}) {
  const { t } = useTranslation()
  const [limit, setLimit] = useState(chunk)

  useEffect(() => {
    setLimit(expanded ? text.length : chunk)
  }, [expanded, text.length, chunk])

  const hasMore = text.length > limit
  const shown = hasMore ? text.slice(0, limit) : text

  const showMore = () => setLimit((current) => {
    const target = current + chunk
    if (target >= text.length) return text.length
    const space = text.lastIndexOf(' ', target)
    return space > current ? space : target
  })

  return (
    <div className={className} style={{ whiteSpace: 'pre-wrap' }}>
      <MentionText text={shown} mentions={mentions} />
      {hasMore && (
        <>
          {' … '}
          <button onClick={showMore} className={styles.seeMore}>{t('messaging.seeMore', 'Voir plus')}</button>
        </>
      )}
    </div>
  )
}
