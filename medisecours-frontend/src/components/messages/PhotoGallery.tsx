'use client'

/** Galerie compacte dans la bulle : 2 colonnes, 4 vignettes max, +N pour la suite. */

import { useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { PhotoEdit } from './PhotoEditorModal'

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
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 3, width: images.length === 1 ? 260 : 320 }}>
        {shown.map((img, i) => (
          <button key={i} onClick={() => setViewer(i)} style={{ position: 'relative', padding: 0, border: 'none', background: '#000', overflow: 'hidden', aspectRatio: '1 / 1', cursor: 'pointer' }}>
            <img src={img.url} alt={img.name || ''} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `rotate(${img.edit?.rotation ?? 0}deg)`, filter: filterOf(img.edit) }} />
            {extra > 0 && i === shown.length - 1 && (
              <span style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.5)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 600 }}>+{extra}</span>
            )}
          </button>
        ))}
      </div>

      {viewer !== null && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 95, background: 'rgba(0,0,0,.92)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setViewer(null)}>
          <img src={images[viewer].url} alt="" style={{ maxWidth: '90vw', maxHeight: '88vh', objectFit: 'contain', transform: `rotate(${images[viewer].edit?.rotation ?? 0}deg)`, filter: filterOf(images[viewer].edit) }} />
          {viewer > 0 && <button onClick={(e) => { e.stopPropagation(); setViewer(viewer - 1) }} style={{ position: 'absolute', left: 20, color: '#fff', border: 'none', background: 'rgba(255,255,255,.15)', borderRadius: '50%', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><ChevronLeft size={24} /></button>}
          {viewer < images.length - 1 && <button onClick={(e) => { e.stopPropagation(); setViewer(viewer + 1) }} style={{ position: 'absolute', right: 20, color: '#fff', border: 'none', background: 'rgba(255,255,255,.15)', borderRadius: '50%', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><ChevronRight size={24} /></button>}
          <button onClick={() => setViewer(null)} style={{ position: 'absolute', top: 18, right: 22, color: '#fff', border: 'none', background: 'rgba(255,255,255,.15)', borderRadius: '50%', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={24} /></button>
          <span style={{ position: 'absolute', bottom: 24, color: 'rgba(255,255,255,.8)', fontSize: 13 }}>{viewer + 1} / {images.length}</span>
        </div>
      )}
    </>
  )
}
