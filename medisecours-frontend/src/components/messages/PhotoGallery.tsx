'use client'

/** Galerie compacte dans la bulle : 2 colonnes, 4 vignettes max, +N pour la suite. */

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import styles from './PhotoGallery.module.css'

export type PhotoEdit = {
  rotation: number
  enhance: boolean
  pixelate: boolean
  aspect: 'free' | 'square' | 'wide'
  texts: Array<{ id: string; x: number; y: number; value: string }>
  emojis: Array<{ id: string; x: number; y: number; value: string }>
  strokes: Array<{ id: string; points: Array<{ x: number; y: number }> }>
}

export type GalleryImage = { url: string; name?: string; size?: number; edit?: PhotoEdit | null }

const filterOf = (e?: PhotoEdit | null) => [
  e?.enhance ? 'brightness(1.15) contrast(1.12) saturate(1.1)' : '',
  e?.pixelate ? 'blur(3px)' : '',
].filter(Boolean).join(' ') || 'none'

export default function PhotoGallery({ images }: { images: GalleryImage[] }) {
  const [viewer, setViewer] = useState<number | null>(null)
  if (!images.length) return null
  const shown = images.slice(0, 4)
  const extra = images.length - shown.length
  const cols = images.length === 1 ? 1 : 2

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 3, width: '100%' }}>
        {shown.map((img, i) => (
          <button key={i} onClick={() => setViewer(i)} style={{ position: 'relative', padding: 0, border: 'none', background: '#000', overflow: 'hidden', aspectRatio: '1 / 1', cursor: 'pointer' }}>
            <img src={img.url} alt={img.name || ''} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `rotate(${img.edit?.rotation ?? 0}deg)`, filter: filterOf(img.edit) }} />
            {extra > 0 && i === shown.length - 1 && (
              <span style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.5)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 600 }}>+{extra}</span>
            )}
          </button>
        ))}
      </div>

      {viewer !== null && typeof document !== 'undefined' && createPortal(
        <div className={styles.viewer} onClick={() => setViewer(null)}>
          <img className={styles.image} src={images[viewer].url} alt={images[viewer].name || ''}
            onClick={(e) => e.stopPropagation()}
            style={{ transform: `rotate(${images[viewer].edit?.rotation ?? 0}deg)`, filter: filterOf(images[viewer].edit) }} />

          {viewer > 0 && (
            <button className={`${styles.nav} ${styles.prev}`} title="Précédent"
              onClick={(e) => { e.stopPropagation(); setViewer(viewer - 1) }}><ChevronLeft size={26} /></button>
          )}
          {viewer < images.length - 1 && (
            <button className={`${styles.nav} ${styles.next}`} title="Suivant"
              onClick={(e) => { e.stopPropagation(); setViewer(viewer + 1) }}><ChevronRight size={26} /></button>
          )}
          <button className={styles.close} title="Fermer" onClick={() => setViewer(null)}><X size={26} /></button>
          <span className={styles.counter}>{viewer + 1} / {images.length}</span>
        </div>,
        document.body,
      )}
    </>
  )
}
