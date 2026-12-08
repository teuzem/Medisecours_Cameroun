'use client'

/**
 * Visionneuse de document de la messagerie, fidèle à WhatsApp Web :
 * expéditeur et date en en-tête, acciones complètes (important, épingler,
 * réagir, transférer, télécharger), navigation entre documents de la
 * discussion et, pour les PDF, rail de pages avec zoom.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, ExternalLink, FileText, Forward,
  Loader2, Pencil, Pin, Search, Smile, Star, X, ZoomIn, ZoomOut,
} from 'lucide-react'
import api from '@/api/axios'
import type { ChatMessage } from '@/hooks/useMessaging'
import UserAvatar from './UserAvatar'
import styles from './DocumentViewer.module.css'

export type ViewerDoc = {
  url: string
  name: string
  mimeType?: string
  size?: number
  message: ChatMessage | null
}

type Props = {
  doc: ViewerDoc | null
  senderLabel: string
  senderPhoto?: string | null
  dateLabel: string
  documents: ChatMessage[]
  onClose: () => void
  onNavigate: (message: ChatMessage) => void
  onForward: (message: ChatMessage) => void
  onReact: (message: ChatMessage, emoji: string) => void
  onPinToggle: (message: ChatMessage) => void
  pinned: boolean
  important: boolean
  onToggleImportant: (message: ChatMessage) => void
}

const DOC_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏']

function kindOf(name: string, mime?: string): 'pdf' | 'image' | 'video' | 'audio' | 'text' | 'csv' | 'other' {
  const ext = (name.split('.').pop() || '').toLowerCase()
  const m = (mime ?? '').toLowerCase()
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'].includes(ext)) return 'image'
  if (m.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v'].includes(ext)) return 'video'
  if (m.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) return 'audio'
  if (m.includes('csv') || ext === 'csv') return 'csv'
  if (m.startsWith('text/') || ['txt', 'md', 'json', 'log', 'xml'].includes(ext)) return 'text'
  return 'other'
}

export default function DocumentViewer({ doc, senderLabel, senderPhoto, dateLabel, documents, onClose, onNavigate, onForward, onReact, onPinToggle, pinned, important, onToggleImportant }: Props) {
  const { t } = useTranslation()
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [textContent, setTextContent] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState<number | null>(null)
  const [zoom, setZoom] = useState(100)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reactOpen, setReactOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const findInputRef = useRef<HTMLInputElement>(null)

  const kind = useMemo(() => (doc ? kindOf(doc.name, doc.mimeType) : 'other'), [doc])
  const docIndex = doc?.message ? documents.findIndex((m) => m.id === doc.message?.id) : -1
  const hasPrevDoc = docIndex > 0
  const hasNextDoc = docIndex >= 0 && docIndex < documents.length - 1

  useEffect(() => {
    if (!doc) return undefined
    let cancelled = false
    let createdUrl: string | null = null
    void Promise.resolve().then(() => {
      if (cancelled) return undefined
      setLoading(true)
      setFailed(false)
      setTextContent(null)
      setPage(1)
      setZoom(100)
      setPageCount(null)
      setMenuOpen(false)
      setReactOpen(false)
      setFindOpen(false)
      setFindQuery('')
      return api.get(doc.url, { responseType: 'blob', timeout: 60000 })
    }).then(async (res) => {
      if (!res) return
      if (cancelled) return
      const blob: Blob = res.data
      createdUrl = URL.createObjectURL(blob)
      setObjectUrl(createdUrl)
      setLoading(false)
      if (kind === 'pdf') {
        try {
          const buffer = await blob.arrayBuffer()
          const text = new TextDecoder('latin1').decode(buffer)
          const matches = text.match(/\/Type\s*\/Page(?![a-zA-Z])/g)
          if (!cancelled && matches) setPageCount(matches.length)
        } catch { /* compteur de pages optionnel */ }
      }
      if (kind === 'text' || kind === 'csv') {
        try { setTextContent(await blob.text()) } catch { /* affichage via l'objet sinon */ }
      }
    }).catch(() => { if (!cancelled) { setLoading(false); setFailed(true) } })
    return () => { cancelled = true; if (createdUrl) URL.revokeObjectURL(createdUrl) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.url, doc?.message?.id])

  useEffect(() => {
    if (!doc) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft' && hasPrevDoc && docIndex >= 0) onNavigate(documents[docIndex - 1])
      if (e.key === 'ArrowRight' && hasNextDoc && docIndex >= 0) onNavigate(documents[docIndex + 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [doc, docIndex, documents, hasNextDoc, hasPrevDoc, onClose, onNavigate])

  useEffect(() => { if (findOpen) findInputRef.current?.focus() }, [findOpen])

  const findMatches = useMemo(() => {
    if (!findQuery.trim() || !textContent) return 0
    return textContent.toLowerCase().split(findQuery.trim().toLowerCase()).length - 1
  }, [findQuery, textContent])

  const highlightedText = useMemo(() => {
    if (!textContent || !findQuery.trim()) return textContent
    const needle = findQuery.trim().toLowerCase()
    const parts: Array<{ text: string; hit: boolean }> = []
    let rest = textContent
    for (;;) {
      const idx = rest.toLowerCase().indexOf(needle)
      if (idx < 0) { if (rest) parts.push({ text: rest, hit: false }); break }
      if (idx > 0) parts.push({ text: rest.slice(0, idx), hit: false })
      parts.push({ text: rest.slice(idx, idx + needle.length), hit: true })
      rest = rest.slice(idx + needle.length)
    }
    return parts
  }, [textContent, findQuery])

  if (!doc) return null
  const message = doc.message
  const zoomIn = () => setZoom((z) => Math.min(300, z + 25))
  const zoomOut = () => setZoom((z) => Math.max(50, z - 25))
  const goPage = (next: number) => setPage(Math.max(1, Math.min(pageCount ?? next, next)))

  return (
    <div className={styles.viewer} role="dialog" aria-modal="true" aria-label={doc.name}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <UserAvatar user={{ photoProfil: senderPhoto, prenom: senderLabel }} size={42} />
          <div className={styles.headerTitles}>
            <span className={styles.headerTitle}>{senderLabel} · {doc.name}</span>
            <span className={styles.headerSub}>{dateLabel}</span>
          </div>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.menuWrap}>
            <button type="button" className={styles.editPill} onClick={() => setMenuOpen((v) => !v)}>
              <Pencil size={16} /> {t('messaging.viewer.editPdf', 'Modifier le PDF')} <ChevronDown size={15} />
            </button>
            {menuOpen && objectUrl && (
              <div className={styles.menu}>
                <a href={objectUrl} download={doc.name} onClick={() => setMenuOpen(false)}><Download size={17} /> {t('messaging.download', 'Télécharger')}</a>
                <a href={objectUrl} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}><ExternalLink size={17} /> {t('messaging.viewer.openTab', 'Ouvrir dans un nouvel onglet')}</a>
              </div>
            )}
          </div>
          {(kind === 'text' || kind === 'csv') && (
            <button type="button" className={styles.iconBtn} title={t('messaging.viewer.find', 'Rechercher dans le document')} aria-label={t('messaging.viewer.find', 'Rechercher dans le document')} onClick={() => setFindOpen((v) => !v)}>
              <Search size={20} />
            </button>
          )}
          {message && (
            <button type="button" className={`${styles.iconBtn} ${important ? styles.iconBtnActive : ''}`} title={t('messaging.important', 'Marquer comme important')} aria-label={t('messaging.important', 'Marquer comme important')} onClick={() => onToggleImportant(message)}>
              <Star size={20} fill={important ? '#f5c518' : 'none'} color={important ? '#f5c518' : undefined} />
            </button>
          )}
          {message && (
            <button type="button" className={`${styles.iconBtn} ${pinned ? styles.iconBtnActive : ''}`} title={pinned ? t('messaging.unpin', 'Désépingler') : t('messaging.pin', 'Épingler')} aria-label={pinned ? t('messaging.unpin', 'Désépingler') : t('messaging.pin', 'Épingler')} onClick={() => onPinToggle(message)}>
              <Pin size={20} />
            </button>
          )}
          {message && (
            <div className={styles.menuWrap}>
              <button type="button" className={styles.iconBtn} title={t('messaging.react', 'Réagir')} aria-label={t('messaging.react', 'Réagir')} onClick={() => setReactOpen((v) => !v)}>
                <Smile size={20} />
              </button>
              {reactOpen && (
                <div className={styles.reactRow}>
                  {DOC_EMOJIS.map((emoji) => (
                    <button key={emoji} type="button" onClick={() => { onReact(message, emoji); setReactOpen(false) }}>{emoji}</button>
                  ))}
                </div>
              )}
            </div>
          )}
          {message && (
            <button type="button" className={styles.iconBtn} title={t('messaging.forward', 'Transférer')} aria-label={t('messaging.forward', 'Transférer')} onClick={() => onForward(message)}>
              <Forward size={20} />
            </button>
          )}
          {objectUrl && (
            <a className={styles.iconBtn} href={objectUrl} download={doc.name} title={t('messaging.download', 'Télécharger')} aria-label={t('messaging.download', 'Télécharger')}>
              <Download size={20} />
            </a>
          )}
          <button type="button" className={styles.iconBtn} title={t('messaging.close', 'Fermer')} aria-label={t('messaging.close', 'Fermer')} onClick={onClose}>
            <X size={22} />
          </button>
        </div>
      </header>

      {findOpen && (kind === 'text' || kind === 'csv') && (
        <div className={styles.findBar}>
          <Search size={16} />
          <input ref={findInputRef} value={findQuery} onChange={(e) => setFindQuery(e.target.value)} placeholder={t('messaging.viewer.findPlaceholder', 'Rechercher dans le document')} />
          {findQuery.trim() && <span>{findMatches}</span>}
          <button type="button" onClick={() => { setFindOpen(false); setFindQuery('') }}><X size={16} /></button>
        </div>
      )}

      <div className={styles.body}>
        {loading ? (
          <div className={styles.centerState}><Loader2 size={34} className={styles.spin} /> {t('messaging.loading', 'Chargement…')}</div>
        ) : failed || !objectUrl ? (
          <div className={styles.centerState}>
            <FileText size={44} />
            <p>{t('messaging.viewer.loadError', 'Impossible d’ouvrir ce document.')}</p>
            <a href={doc.url} target="_blank" rel="noreferrer" className={styles.openLink}><ExternalLink size={16} /> {t('messaging.viewer.openTab', 'Ouvrir dans un nouvel onglet')}</a>
          </div>
        ) : kind === 'pdf' ? (
          <div className={styles.pdfScroller}>
            <iframe title={doc.name} src={`${objectUrl}#page=${page}&zoom=${zoom}`} className={styles.pdfFrame} style={{ width: `${zoom}%` }} />
          </div>
        ) : kind === 'image' ? (
          <div className={styles.pdfScroller}>
            <img src={objectUrl} alt={doc.name} className={styles.image} style={{ width: `${zoom}%`, maxWidth: 'none' }} />
          </div>
        ) : kind === 'video' ? (
          <video src={objectUrl} controls className={styles.video} />
        ) : kind === 'audio' ? (
          <div className={styles.centerState}><audio src={objectUrl} controls style={{ width: 'min(560px, 90%)' }} /></div>
        ) : kind === 'csv' && textContent ? (
          <div className={styles.textScroll}>
            <table className={styles.csvTable}>
              <tbody>
                {textContent.split(/\r?\n/).filter(Boolean).slice(0, 200).map((line, i) => (
                  <tr key={i}>{line.split(/[,;]/).map((cell, j) => (i === 0 ? <th key={j}>{cell}</th> : <td key={j}>{cell}</td>))}</tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : kind === 'text' && textContent !== null ? (
          <pre className={styles.textScroll}>{Array.isArray(highlightedText) ? highlightedText.map((part, i) => part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>) : highlightedText}</pre>
        ) : (
          <div className={styles.centerState}>
            <FileText size={44} />
            <p>{doc.name}</p>
            <a href={objectUrl} download={doc.name} className={styles.openLink}><Download size={16} /> {t('messaging.download', 'Télécharger')}</a>
          </div>
        )}

        {kind === 'pdf' && (
          <div className={styles.pageRail}>
            <input className={styles.pageInput} value={page} inputMode="numeric" aria-label={t('messaging.viewer.page', 'Page')}
              onChange={(e) => { const n = Number(e.target.value); if (n > 0) goPage(n) }} />
            {pageCount !== null && <span className={styles.pageTotal}>{pageCount}</span>}
            <span className={styles.railDivider} />
            <button type="button" onClick={() => goPage(page - 1)} disabled={page <= 1} aria-label={t('messaging.viewer.prevPage', 'Page précédente')}><ChevronUp size={18} /></button>
            <button type="button" onClick={() => goPage(page + 1)} disabled={pageCount !== null && page >= pageCount} aria-label={t('messaging.viewer.nextPage', 'Page suivante')}><ChevronDown size={18} /></button>
            <span className={styles.railDivider} />
            <button type="button" onClick={zoomIn} aria-label={t('messaging.viewer.zoomIn', 'Zoomer')}><ZoomIn size={18} /></button>
            <button type="button" onClick={zoomOut} aria-label={t('messaging.viewer.zoomOut', 'Dézoomer')}><ZoomOut size={18} /></button>
          </div>
        )}

        {hasPrevDoc && docIndex >= 0 && (
          <button type="button" className={`${styles.docNav} ${styles.docNavLeft}`} onClick={() => onNavigate(documents[docIndex - 1])} aria-label={t('messaging.viewer.prevDoc', 'Document précédent')}><ChevronLeft size={22} /></button>
        )}
        {hasNextDoc && docIndex >= 0 && (
          <button type="button" className={`${styles.docNav} ${styles.docNavRight}`} onClick={() => onNavigate(documents[docIndex + 1])} aria-label={t('messaging.viewer.nextDoc', 'Document suivant')}><ChevronRight size={22} /></button>
        )}
      </div>
    </div>
  )
}
