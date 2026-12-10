'use client'

/** Éditeur photo plein écran : jusqu'à 20 images, retouches et envoi groupé. */

import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Copy, Download, Grid3x3, Pencil, Plus, Redo2, RotateCcw, RotateCw,
  Send, Smile, Sparkles, Square, Sticker, Type, Undo2, X,
} from 'lucide-react'
import EmojiPicker from './EmojiPicker'
import styles from './PhotoEditorModal.module.css'

export type PhotoEdit = {
  rotation: number
  enhance: boolean
  pixelate: boolean
  aspect: 'free' | 'square' | 'wide'
  texts: { id: string; x: number; y: number; value: string }[]
  emojis: { id: string; x: number; y: number; value: string }[]
  strokes: { id: string; points: { x: number; y: number }[] }[]
}

export type EditedPhoto = {
  id: string
  url: string
  name: string
  size: number
  edit: PhotoEdit
  file: File
}

const MAX_PHOTOS = 20
const emptyEdit = (): PhotoEdit => ({ rotation: 0, enhance: false, pixelate: false, aspect: 'free', texts: [], emojis: [], strokes: [] })
const uid = () => Math.random().toString(36).slice(2, 10)

export default function PhotoEditorModal({ files, onSend, onClose }: {
  files: File[]
  onSend: (photos: EditedPhoto[], caption: string, viewOnce?: boolean) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [photos, setPhotos] = useState<EditedPhoto[]>(() => files.slice(0, MAX_PHOTOS).map((f) => ({
    id: uid(), url: URL.createObjectURL(f), name: f.name, size: f.size, edit: emptyEdit(), file: f,
  })))
  const [past, setPast] = useState<EditedPhoto[][]>([])
  const [future, setFuture] = useState<EditedPhoto[][]>([])
  const [active, setActive] = useState(0)
  const [caption, setCaption] = useState('')
  const [viewOnce, setViewOnce] = useState(false)
  const [tool, setTool] = useState<'draw' | 'text' | 'emoji' | null>(null)
  const [textValue, setTextValue] = useState('')
  const [hd, setHd] = useState(false)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [showEmoji, setShowEmoji] = useState<'caption' | 'overlay' | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const drawing = useRef<string | null>(null)

  const current = photos[active]
  const canUndo = past.length > 0
  const canRedo = future.length > 0

  const commit = useCallback((next: EditedPhoto[]) => {
    setPast((p) => [...p, photos].slice(-30))
    setFuture([])
    setPhotos(next)
  }, [photos])

  const updateEdit = (fn: (e: PhotoEdit) => PhotoEdit) => {
    if (!current) return
    commit(photos.map((p, i) => i === active ? { ...p, edit: fn(p.edit) } : p))
  }

  const undo = () => {
    if (!past.length) return
    const prev = past[past.length - 1]
    setFuture((f) => [photos, ...f].slice(0, 30))
    setPast(past.slice(0, -1))
    setPhotos(prev)
    setActive((i) => Math.min(i, prev.length - 1))
  }
  const redo = () => {
    if (!future.length) return
    const next = future[0]
    setPast((p) => [...p, photos])
    setFuture(future.slice(1))
    setPhotos(next)
  }

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const room = MAX_PHOTOS - photos.length
    if (room <= 0) return
    const added = Array.from(list).slice(0, room).filter((f) => f.type.startsWith('image/')).map((f) => ({
      id: uid(), url: URL.createObjectURL(f), name: f.name, size: f.size, edit: emptyEdit(), file: f,
    }))
    if (added.length) commit([...photos, ...added])
  }

  const duplicate = () => {
    if (!current || photos.length >= MAX_PHOTOS) return
    const copy = { ...current, id: uid(), edit: JSON.parse(JSON.stringify(current.edit)), file: current.file }
    const next = [...photos]
    next.splice(active + 1, 0, copy)
    commit(next)
    setActive(active + 1)
  }

  const removePhoto = (id: string) => {
    if (photos.length <= 1) { setConfirmAbandon(true); return }
    const next = photos.filter((p) => p.id !== id)
    commit(next)
    setActive((i) => Math.min(i, next.length - 1))
  }

  const point = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (tool !== 'draw' || !current) return
    drawing.current = uid()
    const p = point(e)
    updateEdit((ed) => ({ ...ed, strokes: [...ed.strokes, { id: drawing.current!, points: [p] }] }))
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drawing.current) return
    const p = point(e)
    setPhotos((list) => list.map((photo, i) => i === active ? {
      ...photo,
      edit: { ...photo.edit, strokes: photo.edit.strokes.map((s) => s.id === drawing.current ? { ...s, points: [...s.points, p] } : s) },
    } : photo))
  }
  const onPointerUp = () => { if (drawing.current) { drawing.current = null; setPast((p) => [...p].slice(-30)) } }

  const onCanvasClick = (e: React.MouseEvent) => {
    if (!current) return
    if (tool === 'text') {
      const p = point(e as unknown as React.PointerEvent)
      updateEdit((ed) => ({ ...ed, texts: [...ed.texts, { id: uid(), x: p.x, y: p.y, value: textValue || t('messaging.photoText', 'Texte') }] }))
      setTextValue('')
      setTool(null)
    }
  }

  const filter = useMemo(() => {
    const e = current?.edit
    return [e?.enhance ? 'brightness(1.15) contrast(1.12) saturate(1.1)' : '', e?.pixelate ? 'blur(3px)' : ''].filter(Boolean).join(' ') || 'none'
  }, [current])

  const aspectStyle = current?.edit.aspect === 'square' ? { aspectRatio: '1 / 1' }
    : current?.edit.aspect === 'wide' ? { aspectRatio: '16 / 9' } : {}

  if (!current) return null

  return (
    <div className={styles.backdrop}>
      <div className={styles.editor}>
        <div className={styles.topRow}>
          <button className={styles.iconBtn} title={t('messaging.cancel', 'Fermer')} onClick={() => setConfirmAbandon(true)}><X size={24} /></button>
          <div className={styles.history}>
            <button className={styles.iconBtn} disabled={!canUndo} title={t('messaging.undo', 'Annuler')} onClick={undo}><Undo2 size={21} /></button>
            <button className={styles.iconBtn} disabled={!canRedo} title={t('messaging.redo', 'Rétablir')} onClick={redo}><Redo2 size={21} /></button>
          </div>
        </div>

        <div className={styles.toolRow}>
          <button className={styles.iconBtn} title={t('messaging.rotate', 'Pivoter')} onClick={() => updateEdit((e) => ({ ...e, rotation: (e.rotation + 90) % 360 }))}><RotateCw size={20} /></button>
          <button className={styles.iconBtn} title={t('messaging.rotateLeft', 'Pivoter à gauche')} onClick={() => updateEdit((e) => ({ ...e, rotation: (e.rotation + 270) % 360 }))}><RotateCcw size={20} /></button>
          <button className={`${styles.iconBtn} ${current.edit.enhance ? styles.toolOn : ''}`} title={t('messaging.enhance', 'Améliorer')} onClick={() => updateEdit((e) => ({ ...e, enhance: !e.enhance }))}><Sparkles size={20} /></button>
          <button className={`${styles.iconBtn} ${tool === 'draw' ? styles.toolOn : ''}`} title={t('messaging.draw', 'Dessiner')} onClick={() => setTool(tool === 'draw' ? null : 'draw')}><Pencil size={20} /></button>
          <button className={`${styles.iconBtn} ${tool === 'text' ? styles.toolOn : ''}`} title={t('messaging.addText', 'Ajouter du texte')} onClick={() => setTool(tool === 'text' ? null : 'text')}><Type size={20} /></button>
          <button className={`${styles.iconBtn} ${current.edit.aspect !== 'free' ? styles.toolOn : ''}`} title={t('messaging.crop', 'Recadrer')} onClick={() => updateEdit((e) => ({ ...e, aspect: e.aspect === 'free' ? 'square' : e.aspect === 'square' ? 'wide' : 'free' }))}><Square size={20} /></button>
          <button className={`${styles.iconBtn} ${current.edit.pixelate ? styles.toolOn : ''}`} title={t('messaging.blur', 'Flouter')} onClick={() => updateEdit((e) => ({ ...e, pixelate: !e.pixelate }))}><Grid3x3 size={20} /></button>
          <button className={`${styles.iconBtn} ${showEmoji === 'overlay' ? styles.toolOn : ''}`} title={t('messaging.stickers', 'Stickers')} onClick={() => setShowEmoji(showEmoji === 'overlay' ? null : 'overlay')}><Smile size={20} /></button>
          <button className={`${styles.iconBtn} ${hd ? styles.toolOn : ''}`} title="HD" onClick={() => setHd((v) => !v)}><Sticker size={20} /></button>
          <div className={styles.toolSpacer} />
          <button className={styles.iconBtn} title={t('messaging.duplicate', 'Dupliquer')} onClick={duplicate}><Copy size={20} /></button>
          <a className={styles.iconBtn} href={current.url} download={current.name} title={t('messaging.download', 'Télécharger')}><Download size={20} /></a>
        </div>

        {tool === 'text' && (
          <input autoFocus className={styles.textField} value={textValue} onChange={(e) => setTextValue(e.target.value)}
            placeholder={t('messaging.photoText', 'Texte à placer sur la photo')} />
        )}
        {showEmoji === 'overlay' && (
          <div className={styles.emojiPopup}><EmojiPicker placement="inline" mode="emoji" onPick={(e) => { updateEdit((ed) => ({ ...ed, emojis: [...ed.emojis, { id: uid(), x: 50, y: 50, value: e }] })); setShowEmoji(null) }} onClose={() => setShowEmoji(null)} /></div>
        )}

        <div className={styles.stage}>
          <div ref={canvasRef} className={styles.canvas} style={aspectStyle}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onClick={onCanvasClick}>
            <img src={current.url} alt={current.name} draggable={false}
              style={{ transform: `rotate(${current.edit.rotation}deg)`, filter }} />
            <svg className={styles.overlay} viewBox="0 0 100 100" preserveAspectRatio="none">
              {current.edit.strokes.map((s) => <polyline key={s.id} points={s.points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#e11d48" strokeWidth="0.6" strokeLinecap="round" strokeLinejoin="round" />)}
            </svg>
            {current.edit.texts.map((tx) => <span key={tx.id} className={styles.textOverlay} style={{ left: `${tx.x}%`, top: `${tx.y}%` }}>{tx.value}</span>)}
            {current.edit.emojis.map((em) => <span key={em.id} className={styles.emojiOverlay} style={{ left: `${em.x}%`, top: `${em.y}%` }}>{em.value}</span>)}
          </div>
          {hd && <span className={styles.hdBadge}>HD</span>}
        </div>

        <div className={styles.captionRow}>
          <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={t('messaging.typeHere', 'Entrez un message')} />
          <button className={styles.iconBtn} onClick={() => setShowEmoji(showEmoji === 'caption' ? null : 'caption')}><Smile size={21} /></button>
          {showEmoji === 'caption' && <div className={styles.captionEmoji}><EmojiPicker placement="inline" onPick={(e) => { setCaption((c) => c + e); setShowEmoji(null) }} onClose={() => setShowEmoji(null)} /></div>}
        </div>

        <div className={styles.bottomRow}>
          <div className={styles.thumbs}>
            {photos.map((p, i) => (
              <button key={p.id} className={`${styles.thumb} ${i === active ? styles.thumbActive : ''}`} onClick={() => setActive(i)}>
                <img src={p.url} alt={p.name} />
                <span className={styles.thumbRemove} onClick={(e) => { e.stopPropagation(); removePhoto(p.id) }}><X size={12} /></span>
              </button>
            ))}
            {photos.length < MAX_PHOTOS && (
              <button className={styles.addThumb} onClick={() => fileRef.current?.click()}><Plus size={24} /></button>
            )}
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          </div>
          <div className={styles.sendWrap}>
            {photos.length === 1 && (
              <button
                type="button"
                className={`${styles.viewOnceBtn} ${viewOnce ? styles.viewOnceBtnOn : ''}`}
                onClick={() => setViewOnce((v) => !v)}
                title={t('messaging.viewOnce.singleView', 'Vue unique')}
                aria-label={t('messaging.viewOnce.singleView', 'Vue unique')}
                aria-pressed={viewOnce}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" strokeDasharray="3 3" strokeLinecap="round" />
                  <path d="M10.2 15.2 7 12l3.2-3.2M7.6 12H14a3.2 3.2 0 0 1 3.2 3.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
            {photos.length > 1 && <span className={styles.countBadge}>{photos.length}</span>}
            <button className={styles.sendBtn} onClick={() => onSend(photos, caption, photos.length === 1 ? viewOnce : false)}><Send size={24} /></button>
          </div>
        </div>
      </div>

      {confirmAbandon && (
        <div className={styles.confirmBackdrop} onClick={() => setConfirmAbandon(false)}>
          <div className={styles.confirm} onClick={(e) => e.stopPropagation()}>
            <h3>{t('messaging.abandonSelection', 'Abandonner la sélection ?')}</h3>
            <button className={styles.abandon} onClick={onClose}>{t('messaging.abandon', 'Abandonner')}</button>
            <button className={styles.keep} onClick={() => setConfirmAbandon(false)}>{t('messaging.cancel', 'Annuler')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
