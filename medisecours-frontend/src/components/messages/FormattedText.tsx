'use client'

/**
 * Rendu sûr de la mise en forme WhatsApp : aucun HTML injecté, seulement des
 * éléments React. Marqueurs : **gras**, _italique_, ~~barré~~, `code`,
 * `> citation`, `- puce`, `1. liste numérotée`.
 */

import type { ReactNode } from 'react'
import styles from './FormattedText.module.css'

type Marker = { token: string; wrap: (content: ReactNode, key: string) => ReactNode; literal?: boolean }

const MARKERS: Marker[] = [
  { token: '**', wrap: (content, key) => <strong key={key} className={styles.bold}>{content}</strong> },
  { token: '~~', wrap: (content, key) => <del key={key} className={styles.strike}>{content}</del> },
  { token: '`', wrap: (content, key) => <code key={key} className={styles.code}>{content}</code>, literal: true },
  { token: '_', wrap: (content, key) => <em key={key} className={styles.italic}>{content}</em> },
]

const LINK_RE = /((?:https?:\/\/|www\.)[^\s<]+)|([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})|(\+\d{1,3}[\s().-]?\d[\d\s().-]{6,}\d|\b\d{2}(?:[\s.-]\d{2}){3,}\b|\b\d{9}\b)/gi

function linkify(text: string, prefix: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(LINK_RE)) {
    const start = match.index ?? 0
    let token = match[0]
    const trailing = /[.,;:!?]+$/.exec(token)?.[0] ?? ''
    if (trailing) token = token.slice(0, -trailing.length)
    if (start > last) out.push(<span key={`${prefix}-p-${out.length}`}>{text.slice(last, start)}</span>)
    const key = `${prefix}-l-${out.length}`
    if (match[2]) {
      out.push(<a key={key} href={`mailto:${token}`} className={styles.emailLink}>{token}</a>)
    } else if (match[3]) {
      out.push(<a key={key} href={`tel:${token.replace(/[^\d+]/g, '')}`} className={styles.phoneLink}>{token}</a>)
    } else {
      const href = token.startsWith('www.') ? `https://${token}` : token
      out.push(<a key={key} href={href} target="_blank" rel="noreferrer" className={styles.urlLink}>{token}</a>)
    }
    if (trailing) out.push(<span key={`${prefix}-tp-${out.length}`}>{trailing}</span>)
    last = start + token.length + trailing.length
  }
  if (last < text.length) out.push(<span key={`${prefix}-p-${out.length}`}>{text.slice(last)}</span>)
  return out.length ? out : [<span key={`${prefix}-plain`}>{text}</span>]
}

function parseInline(text: string, prefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let buffer = ''
  let index = 0

  const flush = () => {
    if (!buffer) return
    nodes.push(...linkify(buffer, `${prefix}-t-${nodes.length}`))
    buffer = ''
  }

  while (index < text.length) {
    let best: { at: number; close: number; marker: Marker } | null = null
    for (const marker of MARKERS) {
      const at = text.indexOf(marker.token, index)
      if (at < 0) continue
      const close = text.indexOf(marker.token, at + marker.token.length)
      if (close < 0) continue
      if (close === at + marker.token.length) continue
      if (!best || at < best.at) best = { at, close, marker }
    }
    if (!best) {
      buffer += text.slice(index)
      break
    }
    buffer += text.slice(index, best.at)
    flush()
    const content = text.slice(best.at + best.marker.token.length, best.close)
    nodes.push(best.marker.wrap(
      best.marker.literal ? content : parseInline(content, `${prefix}-${best.at}`),
      `${prefix}-m-${best.at}`,
    ))
    index = best.close + best.marker.token.length
  }
  flush()
  return nodes
}

type BlockType = 'quote' | 'bullet' | 'ordered' | null

function blockType(line: string): BlockType {
  if (/^>\s?/.test(line)) return 'quote'
  if (/^[-*]\s+/.test(line)) return 'bullet'
  if (/^\d+\.\s+/.test(line)) return 'ordered'
  return null
}

function stripPrefix(line: string, type: BlockType): string {
  if (type === 'quote') return line.replace(/^>\s?/, '')
  if (type === 'bullet') return line.replace(/^[-*]\s+/, '')
  if (type === 'ordered') return line.replace(/^\d+\.\s+/, '')
  return line
}

export default function FormattedText({ text }: { text: string }) {
  const lines = String(text ?? '').split('\n')
  const blocks: ReactNode[] = []
  let index = 0

  while (index < lines.length) {
    const type = blockType(lines[index])
    if (type) {
      const items: string[] = []
      while (index < lines.length && blockType(lines[index]) === type) {
        items.push(stripPrefix(lines[index], type))
        index++
      }
      const key = `block-${index}`
      if (type === 'quote') {
        const content = items.map((item, i) => (
          <span key={`${key}-${i}`}>{parseInline(item, `${key}-${i}`)}{i < items.length - 1 ? <br /> : null}</span>
        ))
        blocks.push(<blockquote key={key} className={styles.quote}>{content}</blockquote>)
      } else {
        const content = items.map((item, i) => <li key={`${key}-${i}`}>{parseInline(item, `${key}-${i}`)}</li>)
        blocks.push(type === 'ordered'
          ? <ol key={key} className={styles.list}>{content}</ol>
          : <ul key={key} className={styles.list}>{content}</ul>)
      }
      continue
    }

    blocks.push(<span key={`line-${index}`}>{parseInline(lines[index], `line-${index}`)}{index < lines.length - 1 ? '\n' : null}</span>)
    index++
  }

  return <>{blocks}</>
}
