'use client'

/** Met en évidence les mentions @membre/@tous et les occurrences recherchées. */

import styles from './WhatsAppChat.module.css'

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export default function MentionText({ text, mentions, detect, query }: {
  text: string
  mentions: string[]
  detect?: boolean
  query?: string
}) {
  const tokens = detect ? (text.match(/@[^\s@]+/g) ?? []) : []
  const names = Array.from(new Set([...mentions, ...tokens].filter(Boolean))).sort((a, b) => b.length - a.length)
  const needle = (query ?? '').trim()
  if (!names.length && !needle) return <>{text}</>

  const parts = names.length || needle
    ? text.split(new RegExp(`(${[...names.map(escape), ...(needle ? [escape(needle)] : [])].join('|')})`, 'gi'))
    : [text]

  return (
    <>
      {parts.map((part, i) => {
        if (needle && part.toLowerCase() === needle.toLowerCase()) {
          return <mark key={i} className={styles.searchHit}>{part}</mark>
        }
        if (names.some((n) => n.toLowerCase() === part.toLowerCase())) {
          return <span key={i} className={styles.mention}>{part}</span>
        }
        return <span key={i}>{part}</span>
      })}
    </>
  )
}
