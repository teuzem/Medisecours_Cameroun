'use client'

/** Met en évidence les mentions @membre et @tous dans le contenu d'un message. */

import styles from './WhatsAppChat.module.css'

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export default function MentionText({ text, mentions, detect }: { text: string; mentions: string[]; detect?: boolean }) {
  const tokens = detect ? (text.match(/@[^\s@]+/g) ?? []) : []
  const names = Array.from(new Set([...mentions, ...tokens].filter(Boolean))).sort((a, b) => b.length - a.length)
  if (!names.length) return <>{text}</>
  const regex = new RegExp(`(${names.map(escape).join('|')})`, 'g')
  return (
    <>
      {text.split(regex).map((part, i) => names.includes(part)
        ? <span key={i} className={styles.mention}>{part}</span>
        : <span key={i}>{part}</span>)}
    </>
  )
}
