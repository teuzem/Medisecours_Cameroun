'use client'

/**
 * Écran d’envoi fidèle à WhatsApp : aperçu plein écran, barre d’outils,
 * légende, vignettes, vue unique ① et horloge de planification.
 * Utilisé pour les photos, les vidéos et les documents.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Clock, Copy, Download, FileText, Grid3x3, Loader2, Pencil, Plus, RotateCcw, Send,
  Smile, Sparkles, Square, Sticker, Type, Undo2, Redo2, X,
} from 'lucide-react'
import EmojiPicker from './EmojiPicker'
import ScheduleSendModal from './ScheduleSendModal'
import styles from './MediaSendComposer.module.css'

export type MediaSendItem = {
  id: string
  file: File
  name: string
  size: number
  url: string
  kind: 'image' | 'video' | 'audio' | 'document'
  edit?: {
    rotation: number
    enhance: boolean
    pixelate: boolean
    aspect: 'free' | 'square' | 'wide'
    texts: Array<{ id: string; x: number; y: number; value: string }>
    emojis: Array<{ id: string; x: number; y: number; value: string }>
    strokes: Array<{ id: string; points: Array<{ x: number; y: number }> }>
  }
}

type Props = {
  files: File[]
  kind?: 'media' | 'document'
  onClose: () => void
  onSend: (items: MediaSendItem[], caption: string, options: { viewOnce: boolean; scheduledFor: Date | null }) => void | Promise<void>
  onAddFiles?: (files: File[]) => void
}

const MAX_ITEMS = 20
const uid = () => Math.random().toString(36).slice(2, 10)
const emptyEdit = (): NonNullable<MediaSendItem['edit']> => ({ rotation: 0, enhance: false, pixelate: false, aspect: 'free', texts: [], emojis: [], strokes: [] })

function kindOf(file: File): MediaSendItem['kind'] {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (file.type.startsWith('audio/')) return 'audio'
  return 'document'
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`
}

function extensionLabel(name: string, mime: string): string {
  const ext = (name.split('.').pop() || '').toUpperCase()
  if (ext) return ext
  return (mime.split('/').pop() || 'FICHIER').toUpperCase().slice(0, 8)
}

export default function MediaSendComposer({ files, kind = 'media', onClose, onSend, onAddFiles }: Props) {
  const { t } = useTranslation()
  const isDocument = kind === 'document'
  const [items, setItems] = useState<MediaSendItem[]>(() => files.slice(0, MAX_ITEMS).map((file) => ({
    id: uid(),
    file,
    name: file.name,
    size: file.size,
    url: URL.createObjectURL(file),
    kind: kindOf(file),
    edit: emptyEdit(),
  })))
  const [active, setActive] = useState(0)
  const [caption, setCaption] = useState('')
  const [viewOnce, setViewOnce] = useState(false)
  const [showEmoji, setShowEmoji] = useState<'caption' | 'overlay' | null>(null)
  const [tool, setTool] = useState<'draw' | 'text' | null>(null)
  const [textValue, setTextValue] = useState('')
  const [hd, setHd] = useState(false)
  const [showSchedule, setShowSchedule] = useState(false)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [busy, setBusy] = useState(false)
  const [past, setPast] = useState<MediaSendItem[][]>([])
  const [future, setFuture] = useState<MediaSendItem[][]>([])
  const [pdfPreviews, setPdfPreviews] = useState<Record<string, string>>({})
  const [pdfErrors, setPdfErrors] = useState<Record<string, boolean>>({})
  const fileRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const drawingRef = useRef<string | null>(null)

  const current = items[active]
  const canUndo = past.length > 0
  const canRedo = future.length > 0
  const isSingle = items.length === 1
  const canViewOnce = isSingle && current && ['image', 'video', 'audio'].includes(current.kind)
  const showTools = !isDocument && current?.kind === 'image'
  const pdfPreview = current ? pdfPreviews[current.id] ?? null : null
  const pdfError = current ? Boolean(pdfErrors[current.id]) : false



  useEffect(() => {
    if (!isDocument || !current || current.kind !== 'document' || !current.name.toLowerCase().endsWith('.pdf')) {
      return undefined
    }
    let cancelled = false
    const currentId = current.id
    const currentFile = current.file
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        const workerUrl = '/vendor/pdf.worker.min.mjs'
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
        const data = await currentFile.arrayBuffer()
        const pdf = await pdfjs.getDocument({ data }).promise
        const page = await pdf.getPage(1)
        const viewport = page.getViewport({ scale: 1.4 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas indisponible')
        await page.render({ canvasContext: ctx, canvas, viewport }).promise
        if (cancelled) return
        const preview = canvas.toDataURL('image/png')
        setPdfPreviews((prev) => ({ ...prev, [currentId]: preview }))
        setPdfErrors((prev) => ({ ...prev, [currentId]: false }))
      } catch {
        if (!cancelled) setPdfErrors((prev) => ({ ...prev, [currentId]: true }))
      }
    })()
    return () => { cancelled = true }
  }, [current, isDocument])

  const commit = useCallback((next: MediaSendItem[]) => {
    setPast((p) => [...p, items].slice(-30))
    setFuture([])
    setItems(next)
  }, [items])

  const updateEdit = useCallback((fn: (edit: NonNullable<MediaSendItem['edit']>) => NonNullable<MediaSendItem['edit']>) => {
    if (!current?.edit) return
    commit(items.map((item, i) => i === active ? { ...item, edit: fn(item.edit!) } : item))
  }, [active, commit, current, items])

  const undo = () => {
    if (!past.length) return
    const prev = past[past.length - 1]
    setFuture((f) => [items, ...f].slice(0, 30))
    setPast(past.slice(0, -1))
    setItems(prev)
    setActive((i) => Math.min(i, prev.length - 1))
  }

  const redo = () => {
    if (!future.length) return
    const next = future[0]
    setPast((p) => [...p, items])
    setFuture(future.slice(1))
    setItems(next)
  }

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const room = MAX_ITEMS - items.length
    if (room <= 0) return
    const added = Array.from(list).slice(0, room).map((file) => ({
      id: uid(),
      file,
      name: file.name,
      size: file.size,
      url: URL.createObjectURL(file),
      kind: kindOf(file),
      ...(isDocument ? {} : { edit: emptyEdit() }),
    }))
    if (added.length) {
      commit([...items, ...added])
      onAddFiles?.(added.map((item) => item.file))
    }
  }

  const duplicate = () => {
    if (!current || items.length >= MAX_ITEMS) return
    const copy: MediaSendItem = {
      ...current,
      id: uid(),
      edit: current.edit ? JSON.parse(JSON.stringify(current.edit)) as MediaSendItem['edit'] : undefined,
    }
    const next = [...items]
    next.splice(active + 1, 0, copy)
    commit(next)
    setActive(active + 1)
  }

  const removeItem = (id: string) => {
    if (items.length <= 1) { setConfirmAbandon(true); return }
    const next = items.filter((item) => item.id !== id)
    commit(next)
    setActive((i) => Math.min(i, next.length - 1))
  }

  const point = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (tool !== 'draw' || !current?.edit) return
    drawingRef.current = uid()
    const p = point(e)
    const strokeId = drawingRef.current
    updateEdit((ed) => ({ ...ed, strokes: [...ed.strokes, { id: strokeId, points: [p] }] }))
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drawingRef.current) return
    const p = point(e)
    setItems((list) => list.map((item, i) => i === active && item.edit ? {
      ...item,
      edit: { ...item.edit, strokes: item.edit.strokes.map((s) => s.id === drawingRef.current ? { ...s, points: [...s.points, p] } : s) },
    } : item))
  }

  const onPointerUp = () => { drawingRef.current = null }

  const onCanvasClick = (e: React.MouseEvent) => {
    if (!current?.edit) return
    if (tool === 'text') {
      const p = point(e as unknown as React.PointerEvent)
      updateEdit((ed) => ({ ...ed, texts: [...ed.texts, { id: uid(), x: p.x, y: p.y, value: textValue || t('messaging.photoText', 'Texte') }] }))
      setTextValue('')
      setTool(null)
    }
  }

  const close = () => setConfirmAbandon(true)

  const sendNow = async () => {
    if (busy || items.length === 0) return
    setBusy(true)
    try { await onSend(items, caption.trim(), { viewOnce: Boolean(canViewOnce && viewOnce), scheduledFor: null }) }
    finally { setBusy(false) }
  }

  const sendScheduled = async (date: Date) => {
    if (busy || items.length === 0) return
    setBusy(true)
    try {
      await onSend(items, caption.trim(), { viewOnce: Boolean(canViewOnce && viewOnce), scheduledFor: date })
      setShowSchedule(false)
    } finally { setBusy(false) }
  }

  const filter = useMemo(() => {
    const e = current?.edit
    return [e?.enhance ? 'brightness(1.15) contrast(1.12) saturate(1.1)' : '', e?.pixelate ? 'blur(3px)' : ''].filter(Boolean).join(' ') || 'none'
  }, [current])

  const aspectStyle = current?.edit?.aspect === 'square' ? { aspectRatio: '1 / 1' }
    : current?.edit?.aspect === 'wide' ? { aspectRatio: '16 / 9' } : undefined

  if (!current) return null

  return (
    <div className={styles.backdrop}>
      <div className={styles.editor}>
        {isDocument ? (
          <div className={styles.docTopBar}>
            <button type="button" className={styles.iconBtn} title={t('messaging.cancel', 'Fermer')} aria-label={t('messaging.cancel', 'Fermer')} onClick={close}><X size={24} /></button>
            <span className={styles.docTitle} title={current.name}>{current.name}</span>
            <span className={styles.docTopSpacer} aria-hidden="true" />
          </div>
        ) : showTools ? (
          <div className={styles.toolRow}>
            <button type="button" className={styles.iconBtn} title={t('messaging.cancel', 'Fermer')} aria-label={t('messaging.cancel', 'Fermer')} onClick={close}><X size={24} /></button>
            <button type="button" className={styles.iconBtn} disabled={!canUndo} title={t('messaging.undo', 'Annuler')} onClick={undo}><Undo2 size={21} /></button>
            <button type="button" className={styles.iconBtn} disabled={!canRedo} title={t('messaging.redo', 'Rétablir')} onClick={redo}><Redo2 size={21} /></button>
            <button type="button" className={styles.iconBtn} title={t('messaging.rotate', 'Pivoter')} onClick={() => updateEdit((e) => ({ ...e, rotation: (e.rotation + 90) % 360 }))}><RotateCcw size={21} /></button>
            <button type="button" className={styles.iconBtn} title={t('messaging.enhance', 'Améliorer')} onClick={() => updateEdit((e) => ({ ...e, enhance: !e.enhance }))}><Sparkles size={20} /></button>
            <button type="button" className={`${styles.iconBtn} ${tool === 'draw' ? styles.toolOn : ''}`} title={t('messaging.draw', 'Dessiner')} onClick={() => setTool(tool === 'draw' ? null : 'draw')}><Pencil size={20} /></button>
            <button type="button" className={`${styles.iconBtn} ${tool === 'text' ? styles.toolOn : ''}`} title={t('messaging.addText', 'Ajouter du texte')} onClick={() => setTool(tool === 'text' ? null : 'text')}><Type size={20} /></button>
            <button type="button" className={styles.iconBtn} title={t('messaging.cropping', 'Recadrer')} onClick={() => updateEdit((e) => ({ ...e, aspect: e.aspect === 'free' ? 'square' : e.aspect === 'square' ? 'wide' : 'free' }))}><Square size={20} /></button>
            <button type="button" className={`${styles.iconBtn} ${current.edit?.pixelate ? styles.toolOn : ''}`} title={t('messaging.blur', 'Flouter')} onClick={() => updateEdit((e) => ({ ...e, pixelate: !e.pixelate }))}><Grid3x3 size={20} /></button>
            <button type="button" className={`${styles.iconBtn} ${showEmoji === 'overlay' ? styles.toolOn : ''}`} title={t('messaging.stickers', 'Stickers')} onClick={() => setShowEmoji(showEmoji === 'overlay' ? null : 'overlay')}><Smile size={20} /></button>
            <button type="button" className={`${styles.iconBtn} ${hd ? styles.toolOn : ''}`} title="HD" aria-label="HD" onClick={() => setHd((v) => !v)}><span className={styles.hdLabel}>HD</span></button>
            <div className={styles.toolSpacer} />
            <button type="button" className={styles.iconBtn} title={t('messaging.duplicate', 'Dupliquer')} onClick={duplicate}><Copy size={20} /></button>
            <a className={styles.iconBtn} href={current.url} download={current.name} title={t('messaging.download', 'Télécharger')}><Download size={20} /></a>
          </div>
        ) : (
          <div className={styles.docTopBar}>
            <button type="button" className={styles.iconBtn} title={t('messaging.cancel', 'Fermer')} aria-label={t('messaging.cancel', 'Fermer')} onClick={close}><X size={24} /></button>
            <span className={styles.docTopSpacer} aria-hidden="true" />
          </div>
        )}

        {tool === 'text' && showTools && (
          <input autoFocus className={styles.textField} value={textValue} onChange={(e) => setTextValue(e.target.value)} placeholder={t('messaging.photoText', 'Texte à placer sur la photo')} />
        )}
        {showEmoji === 'overlay' && showTools && current.edit && (
          <div className={styles.emojiPopup}><EmojiPicker placement="inline" mode="emoji" onPick={(e) => { updateEdit((ed) => ({ ...ed, emojis: [...ed.emojis, { id: uid(), x: 50, y: 50, value: e }] })); setShowEmoji(null) }} onClose={() => setShowEmoji(null)} /></div>
        )}

        <div className={styles.stage}>
          {current.kind === 'image' && (
            <div ref={canvasRef} className={styles.canvas} style={aspectStyle} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onClick={onCanvasClick}>
              <img src={current.url} alt={current.name} draggable={false} style={{ transform: `rotate(${current.edit?.rotation ?? 0}deg)`, filter }} />
              <svg className={styles.overlay} viewBox="0 0 100 100" preserveAspectRatio="none">
                {current.edit?.strokes.map((s) => <polyline key={s.id} points={s.points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#e11d48" strokeWidth="0.6" strokeLinecap="round" strokeLinejoin="round" />)}
              </svg>
              {current.edit?.texts.map((tx) => <span key={tx.id} className={styles.textOverlay} style={{ left: `${tx.x}%`, top: `${tx.y}%` }}>{tx.value}</span>)}
              {current.edit?.emojis.map((em) => <span key={em.id} className={styles.emojiOverlay} style={{ left: `${em.x}%`, top: `${em.y}%` }}>{em.value}</span>)}
            </div>
          )}
          {current.kind === 'video' && <video src={current.url} controls playsInline preload="metadata" className={styles.video} />}
          {current.kind === 'audio' && (
            <div className={styles.audioPreview}>
              <FileText size={42} />
              <strong>{current.name}</strong>
              <audio src={current.url} controls preload="metadata" />
            </div>
          )}
          {current.kind === 'document' && (
            <div className={styles.docPreview}>
              {pdfPreview ? <img src={pdfPreview} alt={current.name} /> : (
                <>
                  <span className={styles.docIcon}><FileText size={72} strokeWidth={1.2} /></span>
                  <strong>{pdfError ? t('messaging.documentPreview.unavailable', 'Aucun aperçu disponible') : t('messaging.documentPreview.generating', 'Génération de l’aperçu…')}</strong>
                  <small>{formatSize(current.size)} - {extensionLabel(current.name, current.file.type)}</small>
                </>
              )}
            </div>
          )}
          {hd && current.kind === 'image' && <span className={styles.hdBadge}>HD</span>}
        </div>

        <div className={styles.captionArea}>
          <div className={styles.captionRow}>
            <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={t('messaging.addCaption', 'Ajouter une légende')} onKeyDown={(e) => { if (e.key === 'Enter') void sendNow() }} />
            <button type="button" className={styles.captionEmojiBtn} onClick={() => setShowEmoji(showEmoji === 'caption' ? null : 'caption')} aria-label={t('messaging.emoji', 'Emoji')}><Smile size={24} /></button>
            {showEmoji === 'caption' && <div className={styles.captionEmoji}><EmojiPicker placement="inline" onPick={(e) => { setCaption((c) => c + e); setShowEmoji(null) }} onClose={() => setShowEmoji(null)} /></div>}
          </div>
          {canViewOnce && (
            <button
              type="button"
              className={`${styles.viewOnceBtn} ${viewOnce ? styles.viewOnceBtnOn : ''}`}
              onClick={() => setViewOnce((v) => !v)}
              title={t('messaging.viewOnce.singleView', 'Vue unique')}
              aria-label={t('messaging.viewOnce.singleView', 'Vue unique')}
              aria-pressed={viewOnce}
            >
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" strokeDasharray="3 3" strokeLinecap="round" />
                <path d="M10.2 15.2 7 12l3.2-3.2M7.6 12H14a3.2 3.2 0 0 1 3.2 3.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
        </div>

        <div className={styles.bottomRow}>
          <div className={styles.thumbs}>
            {items.map((item, i) => (
              <button key={item.id} type="button" className={`${styles.thumb} ${i === active ? styles.thumbActive : ''}`} onClick={() => setActive(i)}>
                {item.kind === 'image' ? <img src={item.url} alt={item.name} /> : item.kind === 'video' ? <video src={item.url} preload="metadata" muted /> : <span className={styles.thumbDoc}><FileText size={20} /><small>{extensionLabel(item.name, item.file.type)}</small></span>}
                <span className={styles.thumbRemove} onClick={(e) => { e.stopPropagation(); removeItem(item.id) }}><X size={12} /></span>
              </button>
            ))}
            {items.length < MAX_ITEMS && (
              <button type="button" className={styles.addThumb} onClick={() => fileRef.current?.click()} aria-label={t('messaging.addMore', 'Ajouter')}><Plus size={24} /></button>
            )}
            <input ref={fileRef} type="file" accept={isDocument ? '*/*' : 'image/*,video/*,audio/*'} multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          </div>
          <div className={styles.sendWrap}>
            <button type="button" className={styles.scheduleBtn} onClick={() => setShowSchedule(true)} title={t('messaging.schedule.title', 'Planifier un message')} aria-label={t('messaging.schedule.title', 'Planifier un message')}>
              <Clock size={27} strokeWidth={1.8} />
            </button>
            <button type="button" className={styles.sendBtn} onClick={() => void sendNow()} disabled={busy} aria-label={t('messaging.send', 'Envoyer')}>
              {busy ? <Loader2 size={30} className={styles.spin} /> : <Send size={32} />}
            </button>
          </div>
        </div>
      </div>

      {showSchedule && <ScheduleSendModal onClose={() => setShowSchedule(false)} onConfirm={sendScheduled} />}
      {confirmAbandon && (
        <div className={styles.confirmBackdrop} onClick={() => setConfirmAbandon(false)}>
          <div className={styles.confirm} onClick={(e) => e.stopPropagation()}>
            <h3>{t('messaging.abandonSelection', 'Abandonner la sélection ?')}</h3>
            <button type="button" className={styles.abandon} onClick={onClose}>{t('messaging.abandon', 'Abandonner')}</button>
            <button type="button" className={styles.keep} onClick={() => setConfirmAbandon(false)}>{t('messaging.cancel', 'Annuler')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
