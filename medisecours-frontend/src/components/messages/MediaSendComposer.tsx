'use client'

/**
 * Écran d’envoi confiné à la zone de conversation, fidèle à WhatsApp :
 * aperçu, barre d’outils originale, légende, vignettes, vue unique ①
 * et horloge de planification. Les retouches photo sont réellement
 * appliquées au fichier envoyé.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlignCenter, AlignLeft, AlignRight, Check, ChevronDown, ChevronUp, Clock, Copy, FileText, Headphones, Loader2, Plus, Redo2, Send, Smile, Trash2, Undo2, X,
} from 'lucide-react'
import EmojiPicker from './EmojiPicker'
import FormatToolbar from './FormatToolbar'
import FormattedText from './FormattedText'
import VideoPlayer from './VideoPlayer'
import AudioPlayer from './AudioPlayer'
import ScheduleSendModal from './ScheduleSendModal'
import ViewOnceIcon from './ViewOnceIcon'
import { docTypeMeta, renderDocumentPreview } from './documentPreview'
import styles from './MediaSendComposer.module.css'

export type PhotoTextItem = {
  id: string; x: number; y: number; value: string; color: string; size: number
  font?: string
  align?: 'left' | 'center' | 'right'
  bgOn?: boolean
  /** Largeur de la boîte de texte en % de l’image (texte qui se replie dedans). */
  w?: number
}

/** Polices de l’éditeur WhatsApp : sans, serif, scripts et Oswald. */
export const TEXT_FONTS = [
  { id: 'poppins', label: 'Poppins', family: "'Poppins', sans-serif", weight: 600 },
  { id: 'times', label: 'Times New Roman', family: "'Times New Roman', Times, serif", weight: 600 },
  { id: 'sans', label: 'Sans Serif', family: "system-ui, 'Segoe UI', Roboto, sans-serif", weight: 600 },
  { id: 'serif', label: 'Serif', family: "Georgia, 'Times New Roman', serif", weight: 600 },
  { id: 'norican', label: 'Norican', family: "'Norican', cursive", weight: 400 },
  { id: 'bryndan', label: 'Bryndan Write', family: "'Bryndan Write', cursive", weight: 400 },
  { id: 'oswald', label: 'Oswald', family: "'Oswald', sans-serif", weight: 600 },
] as const

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim())
  if (!m) return { h: 0, s: 0, v: 0.27 }
  const n = parseInt(m[1], 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : d / max, v: max }
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const mm = v - c
  let r = 0, g = 0, b = 0
  if (h < 60) { r = c; g = x } else if (h < 120) { r = x; g = c } else if (h < 180) { g = c; b = x } else if (h < 240) { g = x; b = c } else if (h < 300) { r = x; b = c } else { r = c; b = x }
  const to = (n: number) => Math.round((n + mm) * 255).toString(16).padStart(2, '0')
  return `#${to(r)}${to(g)}${to(b)}`
}

/** Sélecteur chromatique spectral (saturation/luminosité sur spectre de teintes). */
function ColorSpectrum({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const hsv = hexToHsv(value)
  const pickSv = (clientX: number, clientY: number) => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return
    const fx = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const fy = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
    // x = teinte ; y : blanc en haut, teinte pure au milieu, noir en bas.
    const s = fy <= 0.5 ? fy * 2 : 1
    const v = fy <= 0.5 ? 1 : 1 - (fy - 0.5) * 2
    onChange(hsvToHex(fx * 360, s, v))
  }
  return (
    <div
      ref={ref}
      className={styles.spectrum}
      role="slider"
      aria-label="Spectre de couleurs"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(hsv.h)}
      onPointerDown={(e) => { draggingRef.current = true; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); pickSv(e.clientX, e.clientY) }}
      onPointerMove={(e) => { if (draggingRef.current) pickSv(e.clientX, e.clientY) }}
      onPointerUp={() => { draggingRef.current = false }}
    >
      <span
        className={styles.spectrumThumb}
        style={{
          left: `${(hsv.h / 360) * 100}%`,
          top: `${(hsv.s < 1 ? hsv.s / 2 : 1 - hsv.v / 2) * 100}%`,
          background: value,
        }}
        aria-hidden="true"
      />
    </div>
  )
}

export function textFontMeta(id?: string) {
  return TEXT_FONTS.find((f) => f.id === id) ?? TEXT_FONTS[0]
}

/**
 * Presets d’amélioration de la baguette magique, dans l’ordre WhatsApp
 * (Aucun, Pop, N&B, Froid, Chrome, Film) plus deux transformations
 * pertinentes ajoutées : Document (netteté des scans) et Vif.
 * Chaque preset est une vraie transformation CSS appliquée à l’aperçu
 * et cuite dans le fichier envoyé.
 */
export const FILTER_PRESETS = [
  { id: 'none', labelKey: 'none', label: 'Aucun', filter: '' },
  { id: 'pop', labelKey: 'pop', label: 'Pop', filter: 'saturate(1.5) contrast(1.12) brightness(1.05)' },
  { id: 'nb', labelKey: 'nb', label: 'N&B', filter: 'grayscale(1) contrast(1.08) brightness(1.03)' },
  { id: 'froid', labelKey: 'cold', label: 'Froid', filter: 'sepia(0.35) hue-rotate(180deg) saturate(0.7) brightness(1.08)' },
  { id: 'chrome', labelKey: 'chrome', label: 'Chrome', filter: 'contrast(1.18) saturate(0.82) brightness(1.04)' },
  { id: 'film', labelKey: 'film', label: 'Film', filter: 'sepia(0.55) contrast(1.08) saturate(0.9) brightness(1.0)' },
  { id: 'document', labelKey: 'document', label: 'Document', filter: 'grayscale(0.55) contrast(1.35) brightness(1.18)' },
  { id: 'vif', labelKey: 'vivid', label: 'Vif', filter: 'saturate(1.35) contrast(1.18) brightness(1.06)' },
] as const

export function filterPresetCss(id?: string): string {
  return FILTER_PRESETS.find((p) => p.id === id)?.filter ?? ''
}

/** Texte lisible sur un fond de couleur donnée (arrière-plan de texte). */
function contrastOn(hex: string): string {
  return hex.toLowerCase() === '#ffffff' ? '#111b21' : '#ffffff'
}
export type PhotoStickerItem = { id: string; x: number; y: number; value: string; kind: 'emoji' | 'sticker'; size: number }
export type PhotoShapeItem = { id: string; kind: 'rect' | 'circle' | 'line' | 'arrow'; x: number; y: number; w: number; h: number; color: string; fill: boolean; strokeWidth: number }
export type PhotoStroke = { id: string; points: Array<{ x: number; y: number }>; color: string; width: number }
export type PhotoEditData = {
  rotation: number
  enhance: boolean
  /** Preset d’amélioration sélectionné via la baguette magique (voir FILTER_PRESETS). */
  filter?: string
  pixelate: boolean
  aspect: 'free' | 'square' | 'wide'
  texts: PhotoTextItem[]
  emojis: PhotoStickerItem[]
  strokes: PhotoStroke[]
  shapes: PhotoShapeItem[]
}

export type MediaSendItem = {
  id: string
  file: File
  name: string
  size: number
  url: string
  kind: 'image' | 'video' | 'audio' | 'document'
  edit?: PhotoEditData
  /** Première image de la vidéo (miniature de bulle) et métadonnées connues à l’envoi. */
  poster?: string
  duration?: number
  width?: number
  height?: number
}

type Props = {
  files: File[]
  kind?: 'media' | 'document'
  /** Création de sticker façon WhatsApp : export 512×512 carré, sans légende ni planification. */
  stickerMode?: boolean
  onClose: () => void
  onSend: (items: MediaSendItem[], caption: string, options: { viewOnce: boolean; scheduledFor: Date | null }) => void | Promise<void>
  onAddFiles?: (files: File[]) => void
}

const MAX_ITEMS = 20
const uid = () => Math.random().toString(36).slice(2, 10)
/** Palette partagée partout où la couleur est intégrée (texte, dessin, formes). */
const DRAW_COLORS = ['#424242', '#9aa5ad', '#ffffff', '#29b6f6', '#66cc33', '#b06fe8', '#ff9800', '#ff5252']
const emptyEdit = (): PhotoEditData => ({ rotation: 0, enhance: false, pixelate: false, aspect: 'free', texts: [], emojis: [], strokes: [], shapes: [] })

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

function clamp(n: number, min: number, max: number) { return Math.min(max, Math.max(min, n)) }
function anglePoint(x: number, y: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return { x: 50 + (x - 50) * cos - (y - 50) * sin, y: 50 + (x - 50) * sin + (y - 50) * cos }
}

function WhatsAppRotateIcon() {
  // Rotation WhatsApp Web : un carré au centre, entouré de deux flèches
  // courbes (haut à droite, bas à gauche) — « square with curved arrow ».
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="8.9" y="8.9" width="6.2" height="6.2" rx="1" stroke="currentColor" strokeWidth="1.7" />
      <path d="M4.7 10.2A8.7 8.7 0 0 1 17.8 4.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="m15 4.6 3-.3-.2 3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19.3 13.8A8.7 8.7 0 0 1 6.2 19.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="m9 19.4-3 .3.2-3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function WhatsAppEnhanceIcon() {
  // Amélioration WhatsApp : baguette diagonale (manche en bas à gauche,
  // pointe en haut à droite) avec éclats qui jaillissent de la pointe.
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6.2 17.8 15.8 8.2" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <path d="M17.6 2.6v2.6M20.6 3.8l-1.7 2M14.6 3.8l1.7 2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M5.9 3.1l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8.8-1.9Z" fill="currentColor" />
      <circle cx="11.4" cy="4.4" r="1" fill="currentColor" />
    </svg>
  )
}

function WhatsAppDrawIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m14.8 4.6 4.6 4.6L8.9 19.7l-5 1.2 1.2-5L14.8 4.6Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="m13 6.4 4.6 4.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

function WhatsAppTextIcon() {
  return <span className={styles.aaLabel} aria-hidden="true">Aa</span>
}

function WhatsAppShapeIcon() {
  // Outil « Formes » de WhatsApp : un simple carré en contour.
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4.8" y="4.8" width="14.4" height="14.4" rx="1.6" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
}

function WhatsAppBlurIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {[5, 9, 13, 17].map((x) => [5, 9, 13, 17].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r={x === 9 && y === 9 ? 1.5 : 1.05} />))}
      <circle cx="13" cy="9" r="1.35" />
      <circle cx="9" cy="13" r="1.35" />
    </svg>
  )
}

function WhatsAppEmojiIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.6" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8.3 14.2c.9 1.4 2.2 2.1 3.7 2.1s2.8-.7 3.7-2.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="8.8" cy="9.5" r="1.05" fill="currentColor" />
      <circle cx="15.2" cy="9.5" r="1.05" fill="currentColor" />
    </svg>
  )
}

function WhatsAppStickerIcon() {
  // Sticker WhatsApp : carré aux coins très arrondis, coin inférieur
  // droit replié vers l’intérieur, aucun visage dessiné.
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7.5 3.5h9a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-9a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4Z" stroke="currentColor" strokeWidth="1.7" />
      <path d="M16.9 20.5v-2.8c0-.6.4-1 1-1h2.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m16.9 20.5 3.6-3.7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

function WhatsAppHdIcon() {
  // HD WhatsApp : les lettres HD dans un cadre arrondi, petit engrenage
  // en bas à droite. L’état actif colore l’icône elle-même (toolOn).
  return (
    <svg width="27" height="24" viewBox="0 0 27 24" fill="none" aria-hidden="true">
      <rect x="2.4" y="4" width="16" height="13.5" rx="2.4" stroke="currentColor" strokeWidth="1.6" />
      <text x="10.4" y="11.1" textAnchor="middle" dominantBaseline="central" fontSize="6.9" fontWeight="700" fill="currentColor">HD</text>
      <path d="M20 14.9v2M20 21.4v2M16.7 18.4h-2M23.3 18.4h2M17.7 16.1l-1.4-1.4M22.3 20.6l1.4 1.4M22.3 16.1l1.4-1.4M17.7 20.6l-1.4 1.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="20" cy="18.2" r="2.3" stroke="currentColor" strokeWidth="1.5" fill="none" />
    </svg>
  )
}

function WhatsAppDownloadIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.8v10.4M7.6 10.4 12 14.8l4.4-4.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.8 19.8h14.4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  )
}

/** Pastille de type document : W bleu Word, X vert Excel, P orange, PDF rouge… */
function DocTypeIcon({ file, big = false }: { file: File; big?: boolean }) {
  const meta = docTypeMeta(file)
  return (
    <span className={big ? styles.docTypeBig : styles.docTypeIcon} style={{ background: meta.color }} aria-hidden="true">
      {meta.label}
    </span>
  )
}

function ShapeGlyph({ kind }: { kind: PhotoShapeItem['kind'] }) {
  if (kind === 'circle') return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="2" /></svg>
  if (kind === 'line') return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 20 20 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
  if (kind === 'arrow') return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 20 19 5M11 5h8v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="1.5" stroke="currentColor" strokeWidth="2" /></svg>
}

async function bakeImage(item: MediaSendItem, hd: boolean): Promise<File> {
  const edit = item.edit
  const bitmap = await createImageBitmap(item.file)
  const longest = Math.max(bitmap.width, bitmap.height)
  // HD : montée vers 1920 px sur le plus grand côté (plafond 2560),
  // comme le popup WhatsApp (1200×1600 → 1920×2560).
  const scale = hd
    ? Math.min(2.5, Math.max(1, 1920 / longest), 2560 / longest)
    : Math.min(1, 2048 / longest)
  const rotated = edit && [90, 270].includes(((edit.rotation % 360) + 360) % 360)
  const sourceW = Math.max(1, Math.round(bitmap.width * scale))
  const sourceH = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = rotated ? sourceH : sourceW
  canvas.height = rotated ? sourceW : sourceH
  const ctx = canvas.getContext('2d')
  if (!ctx) { bitmap.close(); return item.file }
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate(((edit?.rotation ?? 0) * Math.PI) / 180)
  const presetCss = filterPresetCss(edit?.filter)
  ctx.filter = [
    presetCss,
    !presetCss && edit?.enhance ? 'brightness(1.15) contrast(1.12) saturate(1.1)' : '',
    hd && !edit?.enhance && !presetCss ? 'contrast(1.08) saturate(1.12) brightness(1.02)' : '',
    edit?.pixelate ? 'blur(3px)' : '',
  ].filter(Boolean).join(' ') || 'none'
  ctx.drawImage(bitmap, -sourceW / 2, -sourceH / 2, sourceW, sourceH)
  ctx.restore()
  ctx.filter = 'none'
  bitmap.close()

  // Recadrage : fenêtre centrale calculée avant le dessin des overlays.
  // Les coordonnées normalisées sont ensuite remappées dans cette fenêtre,
  // exactement comme l’aperçu (object-fit: contain dans le cadre recadré).
  let cropX = 0
  let cropY = 0
  let cropW = canvas.width
  let cropH = canvas.height
  if (edit && edit.aspect !== 'free') {
    const targetRatio = edit.aspect === 'square' ? 1 : 16 / 9
    const currentRatio = canvas.width / canvas.height
    if (currentRatio > targetRatio) { cropW = Math.round(canvas.height * targetRatio) } else { cropH = Math.round(canvas.width / targetRatio) }
    cropX = Math.round((canvas.width - cropW) / 2)
    cropY = Math.round((canvas.height - cropH) / 2)
  }

  const toNorm = (x: number, y: number) => anglePoint(x, y, edit?.rotation ?? 0)
  const px = (v: number) => cropX + (v / 100) * cropW
  const py = (v: number) => cropY + (v / 100) * cropH
  const relW = (v: number) => (v / 100) * cropW
  const relH = (v: number) => (v / 100) * cropH

  if (edit) {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const stroke of edit.strokes) {
      if (stroke.points.length < 2) continue
      ctx.strokeStyle = stroke.color
      ctx.lineWidth = Math.max(1, stroke.width * cropW / 100)
      ctx.beginPath()
      stroke.points.forEach((p, i) => { const np = toNorm(p.x, p.y); const X = px(np.x); const Y = py(np.y); if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y) })
      ctx.stroke()
    }
    for (const shape of edit.shapes) {
      const a = toNorm(shape.x, shape.y)
      const b = toNorm(shape.x + shape.w, shape.y + shape.h)
      const X = px(a.x); const Y = py(a.y); const W = relW(b.x - a.x); const H = relH(b.y - a.y)
      ctx.strokeStyle = shape.color
      ctx.lineWidth = Math.max(1, shape.strokeWidth * cropW / 100)
      if (shape.fill) { ctx.fillStyle = shape.color }
      ctx.beginPath()
      if (shape.kind === 'rect') { ctx.rect(X, Y, W, H) } else if (shape.kind === 'circle') { ctx.ellipse(X + W / 2, Y + H / 2, Math.abs(W / 2), Math.abs(H / 2), 0, 0, Math.PI * 2) } else if (shape.kind === 'arrow') {
        ctx.moveTo(X, Y + H); ctx.lineTo(X + W, Y); ctx.lineTo(X + W - Math.max(10, canvas.width * 0.035), Y); ctx.moveTo(X + W, Y); ctx.lineTo(X + W, Y + Math.max(10, canvas.height * 0.035))
      } else { ctx.moveTo(X, Y + H); ctx.lineTo(X + W, Y) }
      if (shape.fill && (shape.kind === 'rect' || shape.kind === 'circle')) ctx.fill()
      ctx.stroke()
    }
    for (const txt of edit.texts) {
      const np = toNorm(txt.x, txt.y)
      const fontSize = Math.max(12, txt.size * cropW / 100)
      const fontMeta = textFontMeta(txt.font)
      ctx.font = `${fontMeta.weight} ${fontSize}px ${fontMeta.family}`
      ctx.textBaseline = 'middle'
      const cx = px(np.x)
      const cy = py(np.y)
      const pad = fontSize * 0.32
      const boxW = txt.w ? relW(txt.w) : undefined
      // Toujours contenu dans la largeur de l’image : le texte se replie
      // au lieu de déborder (aperçu et fichier exporté restent entiers).
      const maxTextW = boxW ? Math.max(10, boxW - pad * 2) : Math.max(10, cropW * 0.96 - pad * 2)
      const lines: string[] = []
      for (const para of txt.value.split('\n')) {
        const words = para.split(/\s+/).filter(Boolean)
        if (words.length === 0) { lines.push(''); continue }
        let line = words[0]
        for (const word of words.slice(1)) {
          if (ctx.measureText(`${line} ${word}`).width > maxTextW) { lines.push(line); line = word } else line = `${line} ${word}`
        }
        lines.push(line)
      }
      const lineH = fontSize * 1.28
      const textW = Math.max(...lines.map((l) => ctx.measureText(l).width), 10)
      const blockW = boxW ?? textW + pad * 2
      const blockH = lines.length * lineH + pad * 1.4
      const align = txt.align ?? 'center'
      if (txt.bgOn) {
        ctx.fillStyle = txt.color
        ctx.beginPath()
        ctx.roundRect(cx - blockW / 2, cy - blockH / 2, blockW, blockH, fontSize * 0.28)
        ctx.fill()
      }
      lines.forEach((line, i) => {
        const ly = cy - blockH / 2 + pad * 0.7 + lineH * (i + 0.5)
        const lx = align === 'left' ? cx - blockW / 2 + pad : align === 'right' ? cx + blockW / 2 - pad : cx
        ctx.textAlign = align
        if (!txt.bgOn) {
          ctx.lineWidth = Math.max(2, fontSize / 8)
          ctx.strokeStyle = 'rgba(0,0,0,0.45)'
          ctx.strokeText(line, lx, ly)
        }
        ctx.fillStyle = txt.bgOn ? contrastOn(txt.color) : txt.color
        ctx.fillText(line, lx, ly)
      })
    }
    for (const sticker of edit.emojis) {
      const np = toNorm(sticker.x, sticker.y)
      const fontSize = Math.max(16, sticker.size * cropW / 100)
      if (sticker.kind === 'emoji') {
        ctx.font = `${fontSize}px Arial, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(sticker.value, px(np.x), py(np.y))
      } else {
        try {
          const img = new Image()
          img.crossOrigin = 'anonymous'
          await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('sticker')); img.src = sticker.value })
          const size = fontSize * 1.4
          ctx.drawImage(img, px(np.x) - size / 2, py(np.y) - size / 2, size, size)
        } catch { /* sticker distant illisible : l’emoji reste dans l’aperçu */ }
      }
    }
  }

  let finalCanvas = canvas
  if (cropX !== 0 || cropY !== 0 || cropW !== canvas.width || cropH !== canvas.height) {
    const cropped = document.createElement('canvas')
    cropped.width = cropW
    cropped.height = cropH
    const cctx = cropped.getContext('2d')
    if (cctx) {
      cctx.fillStyle = '#ffffff'
      cctx.fillRect(0, 0, cropped.width, cropped.height)
      cctx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH)
      finalCanvas = cropped
    }
  }

  // Garde-fou taille serveur (images ≤ 2 Mo) : qualité puis dimensions
  // réduites jusqu’à rentrer dans la limite, jamais d’échec d’envoi silencieux.
  const MAX_IMAGE_BYTES = 1_900_000
  const encodeJpeg = (src: HTMLCanvasElement, quality: number) =>
    new Promise<Blob | null>((resolve) => src.toBlob(resolve, 'image/jpeg', quality))
  let quality = hd ? 0.92 : 0.88
  let blob = await encodeJpeg(finalCanvas, quality)
  while (blob && blob.size > MAX_IMAGE_BYTES && quality > 0.45) {
    quality -= 0.12
    blob = await encodeJpeg(finalCanvas, quality)
  }
  if (blob && blob.size > MAX_IMAGE_BYTES) {
    const smaller = document.createElement('canvas')
    smaller.width = Math.max(1, Math.round(finalCanvas.width * 0.72))
    smaller.height = Math.max(1, Math.round(finalCanvas.height * 0.72))
    const sctx = smaller.getContext('2d')
    if (sctx) {
      sctx.fillStyle = '#ffffff'
      sctx.fillRect(0, 0, smaller.width, smaller.height)
      sctx.drawImage(finalCanvas, 0, 0, smaller.width, smaller.height)
      blob = (await encodeJpeg(smaller, 0.72)) ?? blob
    }
  }
  if (!blob) return item.file
  const base = item.name.replace(/\.[^.]+$/, '') || 'image'
  return new File([blob], `${base}.jpg`, { type: 'image/jpeg' })
}

/** Export sticker WhatsApp : image retouchée recadrée au carré, 512×512 PNG. */
async function bakeSticker(item: MediaSendItem): Promise<File> {
  const baked = await bakeImage(item, false)
  const bmp = await createImageBitmap(baked)
  const side = Math.min(bmp.width, bmp.height)
  const sx = Math.round((bmp.width - side) / 2)
  const sy = Math.round((bmp.height - side) / 2)
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) { bmp.close(); return baked }
  ctx.drawImage(bmp, sx, sy, side, side, 0, 0, 512, 512)
  bmp.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return baked
  return new File([blob], 'sticker.png', { type: 'image/png' })
}

/** Limite fixe d’envoi vidéo (30 Mo) ; au-delà, compression tentée jusqu’à 120 Mo. */
const MAX_VIDEO_BYTES = 30_000_000
const MAX_COMPRESSIBLE_BYTES = 120_000_000

/**
 * Réencode une vidéo trop lourde sous la limite de 30 Mo via MediaRecorder
 * (flux natif de l’élément vidéo si disponible, sinon canevas réduit à 720p).
 * Retourne null si la compression est impossible ou reste trop lourde.
 */
async function compressVideoFile(file: File, onProgress: (pct: number) => void): Promise<File | null> {
  const url = URL.createObjectURL(file)
  const vid = document.createElement('video')
  vid.muted = true
  vid.playsInline = true
  vid.preload = 'auto'
  vid.src = url
  let cleanupDraw: (() => void) | null = null
  try {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        vid.onloadedmetadata = () => resolve()
        vid.onerror = () => reject(new Error('video_load'))
      }),
      // Fichier illisible ou corrompu : ne jamais rester bloqué en compression.
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('video_timeout')), 15000)),
    ])
    const duration = vid.duration
    if (!Number.isFinite(duration) || duration <= 0) return null

    let stream: MediaStream | null = null
    const anyVid = vid as HTMLVideoElement & { captureStream?: () => MediaStream }
    if (typeof anyVid.captureStream === 'function') {
      try { stream = anyVid.captureStream() } catch { stream = null }
    }
    if (!stream) {
      const scale = Math.min(1, 1280 / Math.max(1, vid.videoWidth))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(2, Math.round((vid.videoWidth * scale) / 2) * 2)
      canvas.height = Math.max(2, Math.round((vid.videoHeight * scale) / 2) * 2)
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      const draw = () => { ctx.drawImage(vid, 0, 0, canvas.width, canvas.height) }
      vid.addEventListener('timeupdate', draw)
      draw()
      cleanupDraw = () => vid.removeEventListener('timeupdate', draw)
      stream = (canvas as HTMLCanvasElement & { captureStream: (fps: number) => MediaStream }).captureStream(30)
    }

    const mime = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m))
    if (!mime) return null
    const targetBps = Math.min(6_000_000, Math.max(600_000, ((28_000_000 * 8) / duration) * 0.92))
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: targetBps, audioBitsPerSecond: 128_000 })
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    const stopped = new Promise<Blob | null>((resolve) => { recorder.onstop = () => resolve(new Blob(chunks, { type: mime.split(';')[0] })) })
    const onTime = () => onProgress(Math.min(100, Math.round((vid.currentTime / duration) * 100)))
    vid.addEventListener('timeupdate', onTime)
    recorder.start(400)
    const played = await Promise.race([
      vid.play().then(() => true).catch(() => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 10000)),
    ])
    if (!played) {
      if (recorder.state !== 'inactive') recorder.stop()
      return null
    }
    // Borne dure + chien de garde de progression : une lecture qui ne se
    // termine jamais (ou n’avance jamais) ne doit pas bloquer l’envoi.
    await Promise.race([
      new Promise<void>((resolve) => { vid.onended = () => resolve() }),
      new Promise<never>((_, reject) => {
        let lastT = -1
        let stalls = 0
        const iv = setInterval(() => {
          if (vid.currentTime > lastT + 0.05) { lastT = vid.currentTime; stalls = 0 } else if (++stalls >= 3) {
            clearInterval(iv)
            reject(new Error('compress_stalled'))
          }
        }, 4000)
        setTimeout(() => { clearInterval(iv); reject(new Error('compress_timeout')) }, duration * 1000 + 15000)
      }),
    ])
    if (recorder.state !== 'inactive') recorder.stop()
    vid.removeEventListener('timeupdate', onTime)
    const blob = await stopped
    if (!blob || blob.size > MAX_VIDEO_BYTES) return null
    const ext = mime.includes('mp4') ? 'mp4' : 'webm'
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'video'}-comprimée.${ext}`, { type: mime.split(';')[0] })
  } catch {
    return null
  } finally {
    cleanupDraw?.()
    URL.revokeObjectURL(url)
  }
}

export type VideoMeta = { poster?: string; duration?: number; width?: number; height?: number }

/**
 * Miniature + durée/dimensions réelles d’une vidéo, capturées dans un lecteur
 * séparé. Indispensable pour les WebM dont la durée annoncée est infinie :
 * on force la révélation de la vraie durée, puis on capture une image nette.
 */
export async function captureVideoMeta(file: File): Promise<VideoMeta> {
  const url = URL.createObjectURL(file)
  const vid = document.createElement('video')
  vid.muted = true
  vid.playsInline = true
  vid.preload = 'auto'
  vid.src = url
  const waitEvent = (name: string, timeoutMs: number) => new Promise<void>((resolve) => {
    const timer = setTimeout(() => { vid.removeEventListener(name, onHit); resolve() }, timeoutMs)
    const onHit = () => { clearTimeout(timer); vid.removeEventListener(name, onHit); resolve() }
    vid.addEventListener(name, onHit)
  })
  try {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        vid.onloadedmetadata = () => resolve()
        vid.onerror = () => reject(new Error('video_load'))
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('video_timeout')), 12000)),
    ])
    const width = vid.videoWidth || undefined
    const height = vid.videoHeight || undefined
    let duration: number | undefined = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : undefined
    if (vid.readyState < 2) await waitEvent('loadeddata', 8000)
    if (!duration) {
      duration = await new Promise<number | undefined>((resolve) => {
        const timer = setTimeout(() => { vid.removeEventListener('durationchange', onDur); resolve(undefined) }, 8000)
        const onDur = () => {
          if (Number.isFinite(vid.duration) && vid.duration > 0) {
            clearTimeout(timer)
            vid.removeEventListener('durationchange', onDur)
            resolve(vid.duration)
          }
        }
        vid.addEventListener('durationchange', onDur)
        try { vid.currentTime = 1e7 } catch { clearTimeout(timer); vid.removeEventListener('durationchange', onDur); resolve(undefined) }
      })
    }
    const target = duration ? Math.min(1, Math.max(0.1, duration * 0.25)) : 0.25
    if (Math.abs(vid.currentTime - target) > 0.05) {
      try { vid.currentTime = target } catch { /* image courante ci-dessous */ }
    }
    await waitEvent('seeked', 4000)
    const w = Math.min(480, width || 480)
    const h = Math.max(1, Math.round((w * (height || 270)) / Math.max(1, width || 480)))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return { duration: duration ? Math.round(duration * 10) / 10 : undefined, width, height }
    ctx.drawImage(vid, 0, 0, w, h)
    return {
      poster: canvas.toDataURL('image/jpeg', 0.82),
      duration: duration ? Math.round(duration * 10) / 10 : undefined,
      width,
      height,
    }
  } catch {
    return {}
  } finally {
    URL.revokeObjectURL(url)
  }
}

export default function MediaSendComposer({ files, kind = 'media', stickerMode = false, onClose, onSend, onAddFiles }: Props) {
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
  const [showEmoji, setShowEmoji] = useState<'caption' | 'emoji' | 'sticker' | null>(null)
  const [tool, setTool] = useState<'draw' | 'text' | 'shape' | null>(null)
  const [textValue, setTextValue] = useState('')
  const [textColor, setTextColor] = useState('#ffffff')
  const [textSize, setTextSize] = useState(4.2)
  const [drawColor, setDrawColor] = useState('#ff5252')
  const [textFont, setTextFont] = useState<string>('sans')
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('center')
  const [textBgOn, setTextBgOn] = useState(false)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const [fontMenuOpen, setFontMenuOpen] = useState(false)
  const [colorMenuOpen, setColorMenuOpen] = useState(false)
  const [customHex, setCustomHex] = useState('#00a884')
  const [filterBarOpen, setFilterBarOpen] = useState(false)
  const [compressingId, setCompressingId] = useState<string | null>(null)
  const [compressProgress, setCompressProgress] = useState(0)
  const [videoReject, setVideoReject] = useState<'heavy' | 'failed' | null>(null)
  const [rejectedVideoId, setRejectedVideoId] = useState<string | null>(null)
  const compressTriedRef = useRef<Set<string>>(new Set())
  const itemsRef = useRef<MediaSendItem[]>([])
  useEffect(() => { itemsRef.current = items }, [items])
  const [drawColorMenuOpen, setDrawColorMenuOpen] = useState(false)
  const [drawHex, setDrawHex] = useState('#ff5252')
  const [textEmojiPop, setTextEmojiPop] = useState<null | { x: number; y: number; targetId: string | null }>(null)
  const captionRef = useRef<HTMLTextAreaElement>(null)
  const [capSel, setCapSel] = useState<{ start: number; end: number } | null>(null)
  const editingInputRef = useRef<HTMLTextAreaElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null)
  const [naturalSize, setNaturalSize] = useState<{ id: string; w: number; h: number } | null>(null)
  const [videoNatural, setVideoNatural] = useState<{ id: string; w: number; h: number } | null>(null)

  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const measure = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) setStageSize({ w: r.width, h: r.height })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [drawWidth, setDrawWidth] = useState(0.7)
  const [shapeKind, setShapeKind] = useState<PhotoShapeItem['kind']>('rect')
  const [shapeFill, setShapeFill] = useState(false)
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null)
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null)
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null)
  const [hd, setHd] = useState(false)
  const [hdPopup, setHdPopup] = useState(false)
  const [hdAlert, setHdAlert] = useState<'already' | 'degraded' | null>(null)
  const [hdInfo, setHdInfo] = useState<Record<string, { w: number; h: number; eligible: boolean; reason: 'ready' | 'already' | 'degraded' }>>({})
  const [showSchedule, setShowSchedule] = useState(false)
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [busy, setBusy] = useState(false)
  const [past, setPast] = useState<MediaSendItem[][]>([])
  const [future, setFuture] = useState<MediaSendItem[][]>([])
  const [pdfPreviews, setPdfPreviews] = useState<Record<string, string>>({})
  const [pdfErrors, setPdfErrors] = useState<Record<string, boolean>>({})
  const [docState, setDocState] = useState<'loading' | 'rendered' | 'none'>('loading')
  const docBoxRef = useRef<HTMLDivElement>(null)
  const [prevDocItemId, setPrevDocItemId] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const drawingRef = useRef<string | null>(null)
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null)
  const dragRef = useRef<{ kind: 'text' | 'sticker' | 'shape'; id: string; dx: number; dy: number } | null>(null)
  const resizeRef = useRef<{
    kind: 'text' | 'sticker'; id: string; dir: string
    startX: number; startY: number; cx: number; cy: number; startSize: number; startW: number
  } | null>(null)

  const current = items[active]
  const canUndo = past.length > 0
  const canRedo = future.length > 0
  const isSingle = items.length === 1
  const canViewOnce = !stickerMode && isSingle && current && ['image', 'video', 'audio'].includes(current.kind)
  const showTools = !isDocument && current?.kind === 'image'
  const pdfPreview = current ? pdfPreviews[current.id] ?? null : null
  const pdfError = current ? Boolean(pdfErrors[current.id]) : false
  const selectedShape = current?.edit?.shapes.find((s) => s.id === selectedShapeId) ?? null
  const selectedText = current?.edit?.texts.find((s) => s.id === selectedTextId) ?? null
  const selectedSticker = current?.edit?.emojis.find((s) => s.id === selectedStickerId) ?? null

  useEffect(() => {
    if (!isDocument || !current || current.kind !== 'document' || !current.name.toLowerCase().endsWith('.pdf')) return undefined
    let cancelled = false
    const currentId = current.id
    const currentFile = current.file
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs'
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

  // Aperçu des autres types de documents (DOCX, Excel, CSV, texte,
  // présentations, ODT, archives) rendu dans la boîte dédiée.
  const currentDocKey = current?.id ?? null
  if (currentDocKey !== prevDocItemId) {
    setPrevDocItemId(currentDocKey)
    setDocState('loading')
  }

  useEffect(() => {
    if (!isDocument || !current || current.kind !== 'document') return undefined
    if (current.name.toLowerCase().endsWith('.pdf')) return undefined
    let cancelled = false
    const file = current.file
    const box = docBoxRef.current
    if (box) box.innerHTML = ''
    void (async () => {
      if (!box) { if (!cancelled) setDocState('none'); return }
      const ok = await renderDocumentPreview(file, box)
      if (!cancelled) setDocState(ok ? 'rendered' : 'none')
    })()
    return () => { cancelled = true }
  }, [current, isDocument])

  // Dimensions réelles de l’image active : éligibilité HD
  // (déjà en HD ≥ 1920 px, ou trop dégradée / trop petite / trop compressée).
  useEffect(() => {
    if (!current || current.kind !== 'image') return undefined
    let cancelled = false
    const itemId = current.id
    const file = current.file
    void (async () => {
      try {
        const bmp = await createImageBitmap(file)
        const w = bmp.width
        const h = bmp.height
        bmp.close()
        if (cancelled) return
        const longest = Math.max(w, h)
        const bpp = file.size / Math.max(1, w * h)
        const reason: 'ready' | 'already' | 'degraded' = longest >= 1920 ? 'already' : (longest < 640 || bpp < 0.12) ? 'degraded' : 'ready'
        setHdInfo((prev) => ({ ...prev, [itemId]: { w, h, eligible: reason === 'ready', reason } }))
      } catch {
        if (!cancelled) setHdInfo((prev) => ({ ...prev, [itemId]: { w: 0, h: 0, eligible: false, reason: 'degraded' } }))
      }
    })()
    return () => { cancelled = true }
  }, [current])

  // Miniature + métadonnées capturées depuis l’aperçu dès ses métadonnées prêtes.
  const posterTriedRef = useRef<Set<string>>(new Set())
  const handleVideoMetadata = (info: { duration: number; width: number; height: number; video: HTMLVideoElement }) => {
    const item = items.find((i) => i.kind === 'video' && !i.poster && !posterTriedRef.current.has(i.id))
    if (!item) return
    posterTriedRef.current.add(item.id)
    if (info.width > 0 && info.height > 0) setVideoNatural({ id: item.id, w: info.width, h: info.height })
    const vid = info.video
    void (async () => {
      try {
        // Image décodée d’abord : sans seek pour les durées infinies (WebM),
        // la première image suffit et arrive immédiatement.
        if (vid.readyState < 2) {
          await Promise.race([
            new Promise<void>((resolve) => {
              const h = () => { vid.removeEventListener('loadeddata', h); resolve() }
              vid.addEventListener('loadeddata', h)
            }),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('data_timeout')), 8000)),
          ]).catch(() => {})
        }
        if (info.duration > 0) {
          const target = Math.min(1, Math.max(0.1, info.duration * 0.25))
          if (Math.abs(vid.currentTime - target) > 0.05) {
            vid.currentTime = target
            await Promise.race([
              new Promise<void>((resolve) => {
                const h = () => { vid.removeEventListener('seeked', h); resolve() }
                vid.addEventListener('seeked', h)
              }),
              new Promise<never>((_, reject) => setTimeout(() => reject(new Error('seek_timeout')), 3000)),
            ]).catch(() => {})
          }
        }
        const w = Math.min(480, info.width || 480)
        const h = Math.max(1, Math.round((w * (info.height || 270)) / Math.max(1, info.width || 480)))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(vid, 0, 0, w, h)
        const poster = canvas.toDataURL('image/jpeg', 0.82)
        setItems((prev) => prev.map((it) => (it.id === item.id ? {
          ...it,
          poster,
          duration: info.duration > 0 ? Math.round(info.duration * 10) / 10 : undefined,
          width: info.width || undefined,
          height: info.height || undefined,
        } : it)))
      } catch { /* pas de miniature : la bulle affichera le flux de la vidéo */ }
    })()
  }

  // Vidéos au-delà de 30 Mo : compression réelle tentée, sinon rejet expliqué.
  useEffect(() => {
    const oversized = items.filter((i) => i.kind === 'video' && i.file.size > MAX_VIDEO_BYTES && !compressTriedRef.current.has(i.id))
    if (oversized.length === 0) return undefined
    oversized.forEach((i) => compressTriedRef.current.add(i.id))
    let cancelled = false
    void (async () => {
      for (const item of oversized) {
        if (cancelled) return
        if (item.file.size > MAX_COMPRESSIBLE_BYTES) {
          setRejectedVideoId(item.id)
          setVideoReject('heavy')
          continue
        }
        setCompressingId(item.id)
        setCompressProgress(0)
        const out = await compressVideoFile(item.file, (p) => { if (!cancelled) setCompressProgress(p) }).catch(() => null)
        // Nettoyage inconditionnel : même si l’effet a été nettoyé entre-temps,
        // la puce et le dialogue de rejet doivent toujours se résoudre.
        setCompressingId(null)
        if (out) {
          setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, file: out, name: out.name, size: out.size, url: URL.createObjectURL(out) } : it)))
        } else {
          setRejectedVideoId(item.id)
          setVideoReject('failed')
        }
      }
    })()
    return () => { cancelled = true }
  }, [items])

  const commit = useCallback((next: MediaSendItem[]) => {
    setPast((p) => [...p, items].slice(-30))
    setFuture([])
    setItems(next)
  }, [items])

  const updateEdit = useCallback((fn: (edit: PhotoEditData) => PhotoEditData) => {
    if (!current?.edit) return
    commit(items.map((item, i) => i === active ? { ...item, edit: fn(item.edit!) } : item))
  }, [active, commit, current, items])

  const patchCurrent = useCallback((fn: (item: MediaSendItem) => MediaSendItem) => {
    setItems((list) => list.map((item, i) => i === active ? fn(item) : item))
  }, [active])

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
    return { x: clamp(((e.clientX - r.left) / r.width) * 100, 0, 100), y: clamp(((e.clientY - r.top) / r.height) * 100, 0, 100) }
  }

  const setEditLive = (fn: (edit: PhotoEditData) => PhotoEditData) => {
    patchCurrent((item) => item.edit ? { ...item, edit: fn(item.edit) } : item)
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (!current?.edit) return
    const p = point(e)
    if (tool === 'draw') {
      drawingRef.current = uid()
      const strokeId = drawingRef.current
      const color = drawColor
      const width = drawWidth
      updateEdit((ed) => ({ ...ed, strokes: [...ed.strokes, { id: strokeId, points: [p], color, width }] }))
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (tool === 'shape') {
      shapeStartRef.current = p
      const id = uid()
      setSelectedShapeId(id)
      updateEdit((ed) => ({ ...ed, shapes: [...ed.shapes, { id, kind: shapeKind, x: p.x, y: p.y, w: 0, h: 0, color: drawColor, fill: shapeFill, strokeWidth: 0.7 }] }))
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const p = point(e)
    if (dragRef.current) {
      const drag = dragRef.current
      const nx = clamp(p.x - drag.dx, 2, 98)
      const ny = clamp(p.y - drag.dy, 2, 98)
      setEditLive((ed) => {
        if (drag.kind === 'text') return { ...ed, texts: ed.texts.map((txt) => txt.id === drag.id ? { ...txt, x: nx, y: ny } : txt) }
        if (drag.kind === 'sticker') return { ...ed, emojis: ed.emojis.map((s) => s.id === drag.id ? { ...s, x: nx, y: ny } : s) }
        return { ...ed, shapes: ed.shapes.map((s) => s.id === drag.id ? { ...s, x: nx - s.w / 2, y: ny - s.h / 2 } : s) }
      })
      return
    }
    if (resizeRef.current) {
      const resize = resizeRef.current
      if (resize.kind === 'text') {
        // Coins : la distance au centre règle la taille, le déplacement
        // horizontal règle la largeur de la boîte (texte qui se replie).
        const d0 = Math.max(1, Math.hypot(resize.startX - resize.cx, resize.startY - resize.cy))
        const d1 = Math.hypot(p.x - resize.cx, p.y - resize.cy)
        const nextSize = clamp(resize.startSize * (d1 / d0), 2.5, 32)
        const horiz = resize.dir.includes('e') ? p.x - resize.startX : resize.dir.includes('w') ? resize.startX - p.x : 0
        const nextW = clamp(resize.startW + horiz, 10, 96)
        setEditLive((ed) => ({ ...ed, texts: ed.texts.map((txt) => txt.id === resize.id ? { ...txt, size: nextSize, w: nextW } : txt) }))
      } else {
        const nextSize = clamp(p.x, 3, 30)
        setEditLive((ed) => ({ ...ed, emojis: ed.emojis.map((s) => s.id === resize.id ? { ...s, size: nextSize } : s) }))
      }
      return
    }
    if (drawingRef.current) {
      const strokeId = drawingRef.current
      setEditLive((ed) => ({
        ...ed,
        strokes: ed.strokes.map((s) => s.id === strokeId ? { ...s, points: [...s.points, p] } : s),
      }))
      return
    }
    if (shapeStartRef.current && selectedShapeId) {
      const start = shapeStartRef.current
      const id = selectedShapeId
      setEditLive((ed) => ({
        ...ed,
        shapes: ed.shapes.map((s) => s.id === id ? { ...s, x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) } : s),
      }))
    }
  }

  const endPointer = () => {
    drawingRef.current = null
    shapeStartRef.current = null
    dragRef.current = null
    resizeRef.current = null
  }

  const onCanvasClick = (e: React.MouseEvent) => {
    if (!current?.edit || tool !== 'text' || editingTextId) return
    if (e.timeStamp - lastOverlayTapRef.current < 500) return
    if ((e.target as HTMLElement).closest('input, textarea')) return
    if ((e.target as HTMLElement).closest('[class*="textOverlay"], [class*="stickerOverlay"], [class*="shapeHit"]')) return
    const p = point(e as unknown as React.PointerEvent)
    const id = uid()
    updateEdit((ed) => ({
      ...ed,
      texts: [...ed.texts, {
        id, x: p.x, y: p.y,
        value: textValue.trim() || t('messaging.photoText', 'Texte'),
        color: textColor, size: textSize, font: textFont, align: textAlign, bgOn: textBgOn, w: textBgOn ? 125 : 155,
      }],
    }))
    setSelectedTextId(id)
    setSelectedStickerId(null)
    setSelectedShapeId(null)
    setTextValue('')
    setTool(null)
  }

  /** Sauvegarde du brouillon de texte en cours avant de changer d’outil. */
  const commitDraftIfNeeded = () => {
    if (tool === 'text' && !editingTextId) placeTextAtCenter()
  }

  const applyCaptionFormat = (next: string, selectionStart: number, selectionEnd: number) => {
    setCaption(next)
    requestAnimationFrame(() => {
      const el = captionRef.current
      el?.focus()
      el?.setSelectionRange(selectionStart, selectionEnd)
      setCapSel(selectionEnd > selectionStart ? { start: selectionStart, end: selectionEnd } : null)
    })
  }

  const finishTextEditing = () => {
    if (editingTextId) commitEditingText()
    else placeTextAtCenter()
    setFontMenuOpen(false)
    setColorMenuOpen(false)
    setTool(null)
  }

  const placeTextAtCenter = () => {
    if (!current?.edit || !textValue.trim()) return
    const id = uid()
    updateEdit((ed) => ({
      ...ed,
      texts: [...ed.texts, {
        id, x: 50, y: 45, value: textValue.trim(),
        color: textColor, size: textSize, font: textFont, align: textAlign, bgOn: textBgOn, w: textBgOn ? 125 : 155,
      }],
    }))
    setSelectedTextId(id)
    setSelectedStickerId(null)
    setSelectedShapeId(null)
    setTextValue('')
  }

  const lastTextTapRef = useRef<{ id: string; at: number }>({ id: '', at: 0 })
  const lastOverlayTapRef = useRef<number>(0)

  const startDrag = (kind: 'text' | 'sticker' | 'shape', id: string, x: number, y: number) => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const p = point(e)
    dragRef.current = { kind, id, dx: p.x - x, dy: p.y - y }
    lastOverlayTapRef.current = e.timeStamp
    if (kind === 'text') {
      setSelectedTextId(id); setSelectedStickerId(null); setSelectedShapeId(null)
      // Double-clic manuel : le preventDefault du glisser supprime l’événement dblclick natif.
      const now = e.timeStamp
      const prevTap = lastTextTapRef.current
      if (prevTap.id === id && now - prevTap.at < 450) {
        const tx = current?.edit?.texts.find((txt) => txt.id === id)
        if (tx) { setEditingTextId(id); setEditingValue(tx.value) }
        lastTextTapRef.current = { id: '', at: 0 }
        dragRef.current = null
        return
      }
      lastTextTapRef.current = { id, at: now }
    }
    if (kind === 'sticker') { setSelectedStickerId(id); setSelectedTextId(null); setSelectedShapeId(null) }
    if (kind === 'shape') setSelectedShapeId(id)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const startResize = (kind: 'text' | 'sticker', id: string, dir = 'se') => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const p = point(e)
    const item = kind === 'text'
      ? current?.edit?.texts.find((txt) => txt.id === id)
      : current?.edit?.emojis.find((s) => s.id === id)
    resizeRef.current = {
      kind,
      id,
      dir,
      startX: p.x,
      startY: p.y,
      cx: item?.x ?? 50,
      cy: item?.y ?? 50,
      startSize: item?.size ?? 7,
      startW: kind === 'text' && item && 'w' in item && item.w ? item.w : 40,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    // Écouteurs fenêtre : le redimensionnement suit le pointeur même
    // lorsque la capture du pointeur détourne les événements du canevas.
    const canvasEl = canvasRef.current
    if (!canvasEl) return
    const onMove = (ev: PointerEvent) => {
      const resize = resizeRef.current
      if (!resize || resize.id !== id) return
      const rect = canvasEl.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      const px2 = ((ev.clientX - rect.left) / rect.width) * 100
      const py2 = ((ev.clientY - rect.top) / rect.height) * 100
      if (resize.kind === 'text') {
        const d0 = Math.max(1, Math.hypot(resize.startX - resize.cx, resize.startY - resize.cy))
        const d1 = Math.hypot(px2 - resize.cx, py2 - resize.cy)
        const nextSize = clamp(resize.startSize * (d1 / d0), 2.5, 32)
        const horiz = resize.dir.includes('e') ? px2 - resize.startX : resize.dir.includes('w') ? resize.startX - px2 : 0
        const nextW = clamp(resize.startW + horiz, 10, 96)
        setEditLive((ed) => ({ ...ed, texts: ed.texts.map((txt) => txt.id === resize.id ? { ...txt, size: nextSize, w: nextW } : txt) }))
      } else {
        const nextSize = clamp(px2, 3, 30)
        setEditLive((ed) => ({ ...ed, emojis: ed.emojis.map((s) => s.id === resize.id ? { ...s, size: nextSize } : s) }))
      }
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      resizeRef.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp, { once: true })
  }

  const commitEditingText = () => {
    if (!editingTextId) return
    const value = editingValue.trim()
    if (value) {
      updateEdit((ed) => ({ ...ed, texts: ed.texts.map((txt) => txt.id === editingTextId ? { ...txt, value, w: txt.w ?? (txt.bgOn ? 125 : 155) } : txt) }))
    }
    setEditingTextId(null)
    setEditingValue('')
  }

  const applyTextColor = (color: string) => {
    setTextColor(color)
    setCustomHex(color)
    if (selectedText) {
      updateEdit((ed) => ({ ...ed, texts: ed.texts.map((txt) => txt.id === selectedText.id ? { ...txt, color } : txt) }))
    }
  }

  const toggleTextBg = () => {
    if (selectedText) {
      const next = !selectedText.bgOn
      updateEdit((ed) => ({ ...ed, texts: ed.texts.map((txt) => txt.id === selectedText.id ? { ...txt, bgOn: next } : txt) }))
    } else {
      setTextBgOn((v) => !v)
    }
  }

  const deleteSelected = () => {
    if (!current?.edit) return
    if (selectedTextId) updateEdit((ed) => ({ ...ed, texts: ed.texts.filter((txt) => txt.id !== selectedTextId) }))
    if (selectedStickerId) updateEdit((ed) => ({ ...ed, emojis: ed.emojis.filter((s) => s.id !== selectedStickerId) }))
    if (selectedShapeId) updateEdit((ed) => ({ ...ed, shapes: ed.shapes.filter((s) => s.id !== selectedShapeId) }))
    setSelectedTextId(null)
    setSelectedStickerId(null)
    setSelectedShapeId(null)
  }

  const close = () => setConfirmAbandon(true)

  const prepareItems = async () => {
    if (stickerMode && items[0]) {
      const file = await bakeSticker(items[0])
      return [{ ...items[0], file, name: file.name, size: file.size, url: URL.createObjectURL(file), edit: emptyEdit() }]
    }
    const prepared: MediaSendItem[] = []
    for (const item of items) {
      if (item.kind !== 'image' || !item.edit) { prepared.push(item); continue }
      let edited: File
      try {
        edited = await bakeImage(item, hd)
      } catch {
        prepared.push(item)
        continue
      }
      prepared.push({
        ...item,
        file: edited,
        name: edited.name,
        size: edited.size,
        url: URL.createObjectURL(edited),
        edit: emptyEdit(),
      })
    }
    return prepared
  }

  const sendNow = async () => {
    if (busy || items.length === 0) return
    setBusy(true)
    try { await onSend(await prepareItems(), caption.trim(), { viewOnce: Boolean(canViewOnce && viewOnce), scheduledFor: null }) }
    catch { /* l’appelant affiche l’erreur */ }
    finally { setBusy(false) }
  }

  const sendScheduled = async (date: Date) => {
    if (busy || items.length === 0) return
    setBusy(true)
    try {
      await onSend(await prepareItems(), caption.trim(), { viewOnce: Boolean(canViewOnce && viewOnce), scheduledFor: date })
      setShowSchedule(false)
    } catch { /* l’appelant affiche l’erreur */ }
    finally { setBusy(false) }
  }

  const filter = useMemo(() => {
    const e = current?.edit
    const presetCss = filterPresetCss(e?.filter)
    return [
      presetCss,
      !presetCss && e?.enhance ? 'brightness(1.15) contrast(1.12) saturate(1.1)' : '',
      // Aperçu HD visiblement renforcé dès la sélection dans le popup qualité.
      hd ? 'contrast(1.08) saturate(1.14) brightness(1.03)' : '',
      e?.pixelate ? 'blur(3px)' : '',
    ].filter(Boolean).join(' ') || 'none'
  }, [current, hd])

  const aspectStyle = current?.edit?.aspect === 'square' ? { aspectRatio: '1 / 1' }
    : current?.edit?.aspect === 'wide' ? { aspectRatio: '16 / 9' } : undefined

  if (!current) return null
  const edit = current.edit
  const emojiAnchorText = (editingTextId ? edit?.texts.find((txt) => txt.id === editingTextId) : undefined) ?? selectedText ?? null

  const dismissVideoReject = () => {
    setVideoReject(null)
    if (rejectedVideoId) {
      const next = itemsRef.current.filter((i) => i.id !== rejectedVideoId)
      setRejectedVideoId(null)
      setItems(next)
      if (next.length === 0) onClose()
      else setActive((a) => Math.min(a, next.length - 1))
    }
  }

  // Boîte d’aperçu calculée : image entière visible, ratio respecté, aucun rognage.
  const rotationDeg = edit?.rotation ?? 0
  const rotatedSwap = [90, 270].includes(((rotationDeg % 360) + 360) % 360)
  const natForCurrent = naturalSize && naturalSize.id === current.id ? naturalSize : null
  let canvasBoxStyle: React.CSSProperties | undefined
  if (natForCurrent && stageSize) {
    const ratio = aspectStyle
      ? (current.edit?.aspect === 'square' ? 1 : 16 / 9)
      : (rotatedSwap ? natForCurrent.h / natForCurrent.w : natForCurrent.w / natForCurrent.h)
    const maxW = Math.min(480, Math.max(240, stageSize.w * 0.62))
    const maxH = Math.max(180, stageSize.h - 28)
    const boxW = Math.min(maxW, maxH * ratio)
    canvasBoxStyle = { width: Math.round(boxW), height: Math.round(boxW / ratio) }
  }

  // Boîte vidéo calculée sur la zone réellement disponible (stage) : largeur
  // et hauteur réduites ensemble, ratio natif conservé, bas de la vidéo
  // toujours au-dessus de la barre de légende, quel que soit le format.
  let videoBoxStyle: React.CSSProperties | undefined
  if (current.kind === 'video' && stageSize) {
    const vidNat = videoNatural && videoNatural.id === current.id
      ? videoNatural
      : (current.width && current.height ? { w: current.width, h: current.height } : null)
    const maxW = Math.min(420, Math.max(200, stageSize.w * 0.62), Math.max(160, stageSize.w - 48))
    if (vidNat) {
      const ratio = vidNat.w / vidNat.h
      const maxH = Math.max(160, stageSize.h - 52)
      const boxW = Math.min(maxW, maxH * ratio)
      videoBoxStyle = { width: Math.round(boxW), height: Math.round(boxW / ratio) }
    } else {
      // Avant les métadonnées : boîte contenue par défaut, jamais débordante.
      videoBoxStyle = { width: Math.round(maxW), aspectRatio: '16 / 9' }
    }
  }
  const hdCurrent = hdInfo[current.id]
  const hdLongest = hdCurrent ? Math.max(hdCurrent.w, hdCurrent.h) : 0
  const hdScale = hdLongest > 0 ? Math.min(2.5, Math.max(1, 1920 / hdLongest)) : 1
  const hdDims = hdCurrent && hdLongest > 0 ? { w: Math.round(hdCurrent.w * hdScale), h: Math.round(hdCurrent.h * hdScale) } : null
  const hdEstBytes = Math.round(current.size * Math.pow(hdScale, 1.5))
  const canHd = hdCurrent?.eligible ?? false
  const onHdClick = () => {
    if (hdCurrent && !hdCurrent.eligible) {
      setHdAlert(hdCurrent.reason === 'already' ? 'already' : 'degraded')
    } else {
      setHdPopup((v) => !v)
    }
  }

  return (
    <div className={styles.backdrop}>
      <div className={styles.editor}>
        {isDocument ? (
          <div className={styles.docTopBar}>
            <button type="button" className={styles.iconBtn} title={t('messaging.close', 'Fermer')} aria-label={t('messaging.close', 'Fermer')} onClick={close}><X size={24} /></button>
            <span className={styles.docTitle} title={current.name}>{current.name}</span>
            <span className={styles.docTopSpacer} aria-hidden="true" />
          </div>
        ) : showTools ? (
          <div className={styles.toolRow}>
            <div className={styles.toolGroup}>
              <button type="button" className={styles.iconBtn} title={t('messaging.close', 'Fermer')} aria-label={t('messaging.close', 'Fermer')} onClick={close}><X size={24} /></button>
              <button type="button" className={styles.iconBtn} disabled={!canUndo} title={t('messaging.undo', 'Annuler')} aria-label={t('messaging.undo', 'Annuler')} onClick={undo}><Undo2 size={21} /></button>
              <button type="button" className={styles.iconBtn} disabled={!canRedo} title={t('messaging.redo', 'Rétablir')} aria-label={t('messaging.redo', 'Rétablir')} onClick={redo}><Redo2 size={21} /></button>
            </div>
            <div className={styles.toolSpacer} />
            <div className={`${styles.toolGroup} ${styles.toolGroupMiddle}`}>
              <button type="button" className={styles.iconBtn} title={t('messaging.rotate', 'Pivoter')} aria-label={t('messaging.rotate', 'Pivoter')} onClick={() => updateEdit((e) => ({ ...e, rotation: (e.rotation + 90) % 360 }))}><WhatsAppRotateIcon /></button>
              <button type="button" className={`${styles.iconBtn} ${(edit?.filter && edit.filter !== 'none') || edit?.enhance ? styles.toolOn : ''}`} title={t('messaging.enhance', 'Améliorer')} aria-label={t('messaging.enhance', 'Améliorer')} aria-expanded={filterBarOpen} onClick={() => { commitDraftIfNeeded(); setTool(null); setFilterBarOpen((v) => !v); setShowEmoji(null) }}><WhatsAppEnhanceIcon /></button>
              <button type="button" className={`${styles.iconBtn} ${tool === 'draw' ? styles.toolOn : ''}`} title={t('messaging.draw', 'Dessiner')} aria-label={t('messaging.draw', 'Dessiner')} onClick={() => { commitDraftIfNeeded(); setTool(tool === 'draw' ? null : 'draw'); setShowEmoji(null); setFilterBarOpen(false) }}><WhatsAppDrawIcon /></button>
              <button type="button" className={`${styles.iconBtn} ${tool === 'text' ? styles.toolOn : ''}`} title={t('messaging.addText', 'Ajouter du texte')} aria-label={t('messaging.addText', 'Ajouter du texte')} onClick={() => { if (tool === 'text') { placeTextAtCenter(); } setTool(tool === 'text' ? null : 'text'); setShowEmoji(null); setFilterBarOpen(false) }}><WhatsAppTextIcon /></button>
              <button type="button" className={`${styles.iconBtn} ${tool === 'shape' ? styles.toolOn : ''}`} title={t('messaging.shapes', 'Formes')} aria-label={t('messaging.shapes', 'Formes')} onClick={() => { commitDraftIfNeeded(); setTool(tool === 'shape' ? null : 'shape'); setShowEmoji(null); setFilterBarOpen(false) }}><WhatsAppShapeIcon /></button>
              <button type="button" className={`${styles.iconBtn} ${edit?.pixelate ? styles.toolOn : ''}`} title={t('messaging.blur', 'Flouter')} aria-label={t('messaging.blur', 'Flouter')} onClick={() => updateEdit((e) => ({ ...e, pixelate: !e.pixelate }))}><WhatsAppBlurIcon /></button>
              <button type="button" className={`${styles.iconBtn} ${showEmoji === 'emoji' ? styles.toolOn : ''}`} title={t('messaging.emoji', 'Emoji')} aria-label={t('messaging.emoji', 'Emoji')} onClick={() => { commitDraftIfNeeded(); setShowEmoji(showEmoji === 'emoji' ? null : 'emoji'); setTool(null); setFilterBarOpen(false) }}><WhatsAppEmojiIcon /></button>
              <button type="button" className={`${styles.iconBtn} ${showEmoji === 'sticker' ? styles.toolOn : ''}`} title={t('messaging.stickers', 'Stickers')} aria-label={t('messaging.stickers', 'Stickers')} onClick={() => { commitDraftIfNeeded(); setShowEmoji(showEmoji === 'sticker' ? null : 'sticker'); setTool(null); setFilterBarOpen(false) }}><WhatsAppStickerIcon /></button>
              <span className={styles.hdWrap}>
                <button
                  type="button"
                  className={`${styles.iconBtn} ${hd ? styles.toolOn : ''} ${hdCurrent && !hdCurrent.eligible ? styles.hdBlurred : ''}`}
                  title="HD"
                  aria-label="HD"
                  aria-haspopup="menu"
                  aria-expanded={hdPopup}
                  onClick={onHdClick}
                >
                  <WhatsAppHdIcon />
                </button>
                {hdPopup && (
                  <>
                    <span className={styles.hdBackdrop} onClick={() => setHdPopup(false)} aria-hidden="true" />
                    <div className={styles.hdPopup} role="menu" aria-label={t('messaging.hd.title', 'Qualité de la photo')}>
                      <button type="button" className={styles.hdOption} onClick={() => { setHd(false); setHdPopup(false) }}>
                        <span className={styles.hdOptionText}>
                          <strong>{t('messaging.hd.standard', 'Qualité standard')}</strong>
                          <small>{formatSize(current.size)}{hdCurrent && hdLongest > 0 ? ` · ${hdCurrent.w} x ${hdCurrent.h}` : ''}</small>
                        </span>
                        {!hd && <Check size={20} className={styles.hdOptionCheck} />}
                      </button>
                      <button
                        type="button"
                        className={`${styles.hdOption} ${canHd ? '' : styles.hdOptionDisabled}`}
                        aria-disabled={!canHd}
                        onClick={() => {
                          if (!canHd) { setHdPopup(false); setHdAlert(hdCurrent?.reason === 'already' ? 'already' : 'degraded'); return }
                          setHd(true); setHdPopup(false)
                        }}
                      >
                        <span className={styles.hdOptionText}>
                          <strong>{t('messaging.hd.quality', 'Qualité HD')}</strong>
                          <small>{hdDims ? `${formatSize(hdEstBytes)} · ${hdDims.w} x ${hdDims.h}` : ''}</small>
                        </span>
                        {hd && <Check size={20} className={styles.hdOptionCheck} />}
                      </button>
                      <p className={styles.hdInfo}>{t('messaging.hd.info', 'Les photos HD sont plus nettes. Les photos standard utilisent moins d’espace de stockage et s’envoient plus rapidement.')}</p>
                    </div>
                  </>
                )}
              </span>
            </div>
            <div className={styles.toolSpacer} />
            <div className={`${styles.toolGroup} ${styles.toolGroupRight}`}>
              <button type="button" className={styles.iconBtn} title={t('messaging.duplicate', 'Dupliquer')} aria-label={t('messaging.duplicate', 'Dupliquer')} onClick={duplicate}><Copy size={20} /></button>
              <a className={`${styles.iconBtn} ${styles.downloadBtn}`} href={current.url} download={current.name} title={t('messaging.download', 'Télécharger')} aria-label={t('messaging.download', 'Télécharger')}><WhatsAppDownloadIcon /></a>
            </div>
          </div>
        ) : (
          <div className={styles.docTopBar}>
            <button type="button" className={styles.iconBtn} title={t('messaging.close', 'Fermer')} aria-label={t('messaging.close', 'Fermer')} onClick={close}><X size={24} /></button>
            <span className={styles.docTopSpacer} aria-hidden="true" />
          </div>
        )}

        {tool === 'draw' && showTools && (
          <div className={`${styles.textBar} ${styles.toolBarCenter}`} aria-label={t('messaging.toolOptions', 'Options de dessin')}>
            <div className={styles.colorRow}>
              {DRAW_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`${styles.colorDot} ${drawColor === color ? styles.colorDotOn : ''}`}
                  style={{ background: color }}
                  onClick={() => { setDrawColor(color); setDrawHex(color) }}
                  aria-label={color}
                  aria-pressed={drawColor === color}
                />
              ))}
            </div>
            <span className={styles.colorExpandWrap}>
              <button
                type="button"
                className={styles.chevronBtn}
                aria-expanded={drawColorMenuOpen}
                aria-label={t('messaging.customColor', 'Couleur personnalisée')}
                title={t('messaging.customColor', 'Couleur personnalisée')}
                onClick={() => setDrawColorMenuOpen((v) => !v)}
              >
                {drawColorMenuOpen ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
              </button>
              {drawColorMenuOpen && (
                <div className={styles.colorPop} role="dialog" aria-label={t('messaging.customColor', 'Couleur personnalisée')}>
                  <ColorSpectrum value={drawColor} onChange={(hex) => { setDrawColor(hex); setDrawHex(hex) }} />
                  <div className={styles.colorPopRow}>
                    <span className={styles.colorPopHexDot} style={{ background: drawColor }} aria-hidden="true" />
                    <input
                      className={styles.hexInput}
                      value={drawHex}
                      onChange={(e) => setDrawHex(e.target.value)}
                      aria-label={t('messaging.hexCode', 'Code hexadécimal')}
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className={styles.hexApply}
                      onClick={() => {
                        if (/^#[0-9a-fA-F]{6}$/.test(drawHex)) setDrawColor(drawHex)
                        setDrawColorMenuOpen(false)
                      }}
                    >
                      OK
                    </button>
                  </div>
                </div>
              )}
            </span>
            <div className={styles.brushSizes} role="radiogroup" aria-label={t('messaging.thickness', 'Épaisseur')}>
              {[
                { w: 0.4, px: 7 },
                { w: 0.9, px: 11 },
                { w: 1.5, px: 16 },
                { w: 2.2, px: 22 },
              ].map(({ w, px }) => (
                <button
                  key={w}
                  type="button"
                  role="radio"
                  aria-checked={drawWidth === w}
                  aria-label={`${t('messaging.thickness', 'Épaisseur')} ${w}`}
                  className={styles.brushDotBtn}
                  onClick={() => setDrawWidth(w)}
                >
                  <span className={styles.brushDot} style={{ width: px, height: px }} aria-hidden="true" />
                </button>
              ))}
            </div>
            <button type="button" className={styles.doneBtn} onClick={() => { setDrawColorMenuOpen(false); setTool(null) }}>{t('messaging.done', 'Terminé')}</button>
          </div>
        )}
        {tool === 'text' && showTools && (
          <div className={styles.textBar}>
            <div className={styles.colorRow}>
              {DRAW_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`${styles.colorDot} ${(selectedText?.color ?? textColor) === color ? styles.colorDotOn : ''}`}
                  style={{ background: color }}
                  onClick={() => applyTextColor(color)}
                  aria-label={color}
                  aria-pressed={(selectedText?.color ?? textColor) === color}
                />
              ))}
            </div>
            <span className={styles.colorExpandWrap}>
              <button
                type="button"
                className={styles.chevronBtn}
                aria-expanded={colorMenuOpen}
                aria-label={t('messaging.customColor', 'Couleur personnalisée')}
                title={t('messaging.customColor', 'Couleur personnalisée')}
                onClick={() => { setColorMenuOpen((v) => !v); setFontMenuOpen(false) }}
              >
                {colorMenuOpen ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
              </button>
              {colorMenuOpen && (
                <div className={styles.colorPop} role="dialog" aria-label={t('messaging.customColor', 'Couleur personnalisée')}>
                  <ColorSpectrum value={selectedText?.color ?? textColor} onChange={(hex) => applyTextColor(hex)} />
                  <div className={styles.colorPopRow}>
                    <span className={styles.colorPopHexDot} style={{ background: selectedText?.color ?? textColor }} aria-hidden="true" />
                    <input
                      className={styles.hexInput}
                      value={customHex}
                      onChange={(e) => setCustomHex(e.target.value)}
                      aria-label={t('messaging.hexCode', 'Code hexadécimal')}
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className={styles.hexApply}
                      onClick={() => {
                        if (/^#[0-9a-fA-F]{6}$/.test(customHex)) applyTextColor(customHex)
                        setColorMenuOpen(false)
                      }}
                    >
                      OK
                    </button>
                  </div>
                </div>
              )}
            </span>
            <span className={styles.fontWrap}>
              <button
                type="button"
                className={styles.fontBtn}
                aria-expanded={fontMenuOpen}
                aria-haspopup="menu"
                onClick={() => { setFontMenuOpen((v) => !v); setColorMenuOpen(false) }}
              >
                <span className={styles.fontBtnA} aria-hidden="true">A</span>
                <span>{textFontMeta(selectedText?.font ?? textFont).label}</span>
                {fontMenuOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </button>
              {fontMenuOpen && (
                <div className={styles.fontMenu} role="menu" aria-label={t('messaging.textFont', 'Police du texte')}>
                  {TEXT_FONTS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={(selectedText?.font ?? textFont) === f.id}
                      className={styles.fontMenuItem}
                      style={{ fontFamily: f.family, fontWeight: f.id === 'oswald' ? 600 : 400 }}
                      onClick={() => {
                        setTextFont(f.id)
                        if (selectedText) updateEdit((ed) => ({ ...ed, texts: ed.texts.map((txt) => txt.id === selectedText.id ? { ...txt, font: f.id } : txt) }))
                        setFontMenuOpen(false)
                      }}
                    >
                      <span>{f.label}</span>
                      {(selectedText?.font ?? textFont) === f.id && <Check size={18} />}
                    </button>
                  ))}
                  <div className={styles.fontMenuAlign} role="radiogroup" aria-label={t('messaging.textAlign', 'Alignement du texte')}>
                    {([
                      { id: 'left' as const, Icon: AlignLeft, label: t('messaging.alignLeft', 'Aligner à gauche') },
                      { id: 'center' as const, Icon: AlignCenter, label: t('messaging.alignCenter', 'Centrer') },
                      { id: 'right' as const, Icon: AlignRight, label: t('messaging.alignRight', 'Aligner à droite') },
                    ]).map(({ id, Icon, label }) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={(selectedText?.align ?? textAlign) === id}
                        aria-label={label}
                        title={label}
                        onClick={() => {
                          setTextAlign(id)
                          if (selectedText) updateEdit((ed) => ({ ...ed, texts: ed.texts.map((txt) => txt.id === selectedText.id ? { ...txt, align: id } : txt) }))
                        }}
                      >
                        <Icon size={20} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </span>
            <button
              type="button"
              className={styles.bgToggle}
              aria-pressed={selectedText ? !!selectedText.bgOn : textBgOn}
              onClick={toggleTextBg}
            >
              <span className={`${styles.bgToggleIcon} ${(selectedText ? !!selectedText.bgOn : textBgOn) ? styles.bgToggleIconOn : ''}`} aria-hidden="true">
                {(selectedText ? !!selectedText.bgOn : textBgOn) && <Check size={13} />}
              </span>
              {t('messaging.textBackground', 'Arrière-plan')}
            </button>
            <button type="button" className={styles.doneBtn} onClick={finishTextEditing}>
              {t('messaging.done', 'Terminé')}
            </button>
            <button
              type="button"
              className={styles.trashBtn}
              onClick={deleteSelected}
              disabled={!selectedText}
              aria-label={t('messaging.delete', 'Supprimer')}
              title={t('messaging.delete', 'Supprimer')}
            >
              <Trash2 size={20} />
            </button>
          </div>
        )}
        {tool === 'shape' && showTools && (
          <div className={`${styles.toolOptions} ${styles.toolOptionsBare}`}>
            <div className={styles.shapeRow} role="radiogroup" aria-label={t('messaging.shapes', 'Formes')}>
              {(['rect', 'circle', 'line', 'arrow'] as const).map((kind) => (
                <button key={kind} type="button" className={`${styles.shapeBtn} ${shapeKind === kind ? styles.shapeBtnOn : ''}`} onClick={() => setShapeKind(kind)} aria-label={kind} aria-pressed={shapeKind === kind}><ShapeGlyph kind={kind} /></button>
              ))}
            </div>
            <label className={styles.checkLabel}><input type="checkbox" checked={shapeFill} onChange={(e) => setShapeFill(e.target.checked)} /> {t('messaging.fill', 'Remplir')}</label>
            <div className={styles.colorRow}>
              {DRAW_COLORS.map((color) => (
                <button key={color} type="button" className={`${styles.colorDot} ${drawColor === color ? styles.colorDotOn : ''}`} style={{ background: color }} onClick={() => setDrawColor(color)} aria-label={color} />
              ))}
            </div>
            {selectedShape && <button type="button" className={styles.deleteSelectedBtn} onClick={deleteSelected}>{t('messaging.delete', 'Supprimer')}</button>}
            <button type="button" className={styles.doneBtn} onClick={() => setTool(null)}>{t('messaging.done', 'Terminé')}</button>
          </div>
        )}
        {filterBarOpen && !tool && !showEmoji && showTools && (
          <div className={styles.filterBar} role="radiogroup" aria-label={t('messaging.filters.title', 'Effets')}>
            {FILTER_PRESETS.map((preset) => {
              const active = (edit?.filter ?? 'none') === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={t(`messaging.filters.${preset.labelKey}`, preset.label)}
                  className={styles.filterThumbWrap}
                  onClick={() => updateEdit((e) => ({ ...e, filter: preset.id, enhance: false }))}
                >
                  <span className={styles.filterThumb}>
                    <img src={current.url} alt="" draggable={false} style={preset.filter ? { filter: preset.filter } : undefined} />
                    {active && <span className={styles.filterCheck}><Check size={22} /></span>}
                  </span>
                  <span className={`${styles.filterLabel} ${active ? styles.filterLabelOn : ''}`}>
                    {t(`messaging.filters.${preset.labelKey}`, preset.label)}
                  </span>
                </button>
              )
            })}
            <button type="button" className={styles.doneBtn} onClick={() => setFilterBarOpen(false)}>{t('messaging.done', 'Terminé')}</button>
          </div>
        )}
        {(selectedText || selectedSticker || selectedShape) && (
          <div className={styles.selectionBar}>
            <span>{selectedText ? t('messaging.textSelected', 'Texte sélectionné') : selectedSticker ? t('messaging.stickerSelected', 'Sticker sélectionné') : t('messaging.shapes', 'Formes')}</span>
            <button type="button" onClick={deleteSelected}>{t('messaging.delete', 'Supprimer')}</button>
          </div>
        )}
        {showEmoji && (showEmoji === 'emoji' || showEmoji === 'sticker') && showTools && current.edit && (
          <div className={styles.emojiPopup}><EmojiPicker key={showEmoji} placement="inline" mode={showEmoji === 'sticker' ? 'sticker' : 'emoji'} onPick={(value, kind) => {
            const isUrl = /^https?:\/\//.test(value)
            updateEdit((ed) => ({ ...ed, emojis: [...ed.emojis, { id: uid(), x: 50, y: 50, value, kind: kind === 'gif' || kind === 'sticker' || isUrl ? 'sticker' : 'emoji', size: 9 }] }))
            setShowEmoji(null)
          }} onClose={() => setShowEmoji(null)} /></div>
        )}

        <div className={styles.stage} ref={stageRef}>
          {current.kind === 'image' && (
            <div ref={canvasRef} className={styles.canvas} style={{ ...aspectStyle, ...canvasBoxStyle, ...(tool === 'text' || editingTextId ? { overflow: 'visible' as const } : {}) }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endPointer} onPointerLeave={endPointer} onClick={onCanvasClick}>
              <img
                src={current.url}
                alt={current.name}
                draggable={false}
                onLoad={(e) => setNaturalSize({ id: current.id, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                style={{ transform: `rotate(${edit?.rotation ?? 0}deg)`, filter, ...(aspectStyle || canvasBoxStyle ? { width: '100%', height: '100%' } : {}) }}
              />
              <svg className={styles.overlay} viewBox="0 0 100 100" preserveAspectRatio="none">
                {edit?.strokes.map((s) => <polyline key={s.id} points={s.points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
                {edit?.shapes.map((s) => {
                  const common = { stroke: s.color, strokeWidth: s.strokeWidth, fill: s.fill && (s.kind === 'rect' || s.kind === 'circle') ? s.color : 'none', vectorEffect: 'non-scaling-stroke' as const }
                  if (s.kind === 'circle') return <ellipse key={s.id} {...common} cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={Math.abs(s.w / 2)} ry={Math.abs(s.h / 2)} />
                  if (s.kind === 'arrow') return <g key={s.id} stroke={s.color} strokeWidth={s.strokeWidth} fill="none" vectorEffect="non-scaling-stroke"><path d={`M ${s.x} ${s.y + s.h} L ${s.x + s.w} ${s.y} M ${s.x + s.w - 4} ${s.y} L ${s.x + s.w} ${s.y} L ${s.x + s.w} ${s.y + 4}`} /></g>
                  if (s.kind === 'line') return <line key={s.id} {...common} x1={s.x} y1={s.y + s.h} x2={s.x + s.w} y2={s.y} />
                  return <rect key={s.id} {...common} x={s.x} y={s.y} width={s.w} height={s.h} />
                })}
              </svg>
              {(tool === 'text' || editingTextId) && (
                <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bryndan+Write&family=Norican&family=Oswald:wght@500;600;700&family=Poppins:wght@400;500;600;700&display=swap" />
              )}
              {tool === 'text' && !editingTextId && !selectedText && (
                <textarea
                  autoFocus
                  rows={1}
                  className={styles.inlineTextInput}
                  value={textValue}
                  onChange={(e) => setTextValue(e.target.value)}
                  onInput={(e) => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 120)}px` }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); placeTextAtCenter() }
                    if (e.key === 'Escape') setTool(null)
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    // Bascule vers un bouton de commande : le brouillon est sauvegardé sur l’image.
                    if ((e.relatedTarget as HTMLElement | null)?.closest('button')) placeTextAtCenter()
                  }}
                  placeholder={t('messaging.textInputPlaceholder', 'Saisissez du contenu')}
                  aria-label={t('messaging.textInputPlaceholder', 'Saisissez du contenu')}
                  style={{
                    left: '50%', top: '45%',
                    width: textBgOn ? 'min(450px, 125%)' : 'min(540px, 155%)',
                    fontFamily: textFontMeta(textFont).family,
                    fontWeight: textFontMeta(textFont).weight,
                    fontSize: `${clamp(textSize * 4.2, 12, 64)}px`,
                    color: textBgOn ? contrastOn(textColor) : (textColor === '#ffffff' ? '#111b21' : textColor),
                    background: textBgOn ? textColor : 'transparent',
                    textAlign,
                  }}
                />
              )}
              {edit?.texts.map((tx) => {
                const f = textFontMeta(tx.font)
                if (editingTextId === tx.id) {
                  return (
                    <textarea
                      key={tx.id}
                      ref={editingInputRef}
                      autoFocus
                      rows={1}
                      className={styles.inlineTextInput}
                      value={editingValue}
                      onChange={(e) => setEditingValue(e.target.value)}
                      onInput={(e) => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 120)}px` }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitEditingText() }
                        if (e.key === 'Escape') { setEditingTextId(null); setEditingValue('') }
                      }}
                      onBlur={(e) => {
                        // Ne pas fermer l’édition quand le focus part vers le sélecteur emoji du texte.
                        if ((e.relatedTarget as HTMLElement | null)?.closest('[class*="textEmojiPop"]')) return
                        commitEditingText()
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}
                      aria-label={t('messaging.textInputPlaceholder', 'Saisissez du contenu')}
                      style={{
                        left: `${tx.x}%`, top: `${tx.y}%`,
                        fontFamily: f.family, fontWeight: f.weight,
                        fontSize: `${clamp(tx.size * 4.2, 12, 64)}px`,
                        textAlign: tx.align ?? 'center',
                        color: tx.bgOn ? contrastOn(tx.color) : (tx.color === '#ffffff' ? '#111b21' : tx.color),
                        background: tx.bgOn ? tx.color : 'transparent',
                        width: tx.w ? `${tx.w}%` : (tx.bgOn ? 'min(450px, 125%)' : 'min(540px, 155%)'),
                      }}
                    />
                  )
                }
                return (
                  <span
                    key={tx.id}
                    className={`${styles.textOverlay} ${selectedTextId === tx.id ? styles.textOverlaySelected : ''}`}
                    style={{
                      left: `${tx.x}%`, top: `${tx.y}%`,
                      color: tx.bgOn ? contrastOn(tx.color) : tx.color,
                      background: tx.bgOn ? tx.color : undefined,
                      padding: tx.bgOn ? '0.12em 0.38em' : undefined,
                      borderRadius: tx.bgOn ? 8 : undefined,
                      fontSize: `${clamp(tx.size * 4.2, 12, 64)}px`,
                      fontFamily: f.family,
                      fontWeight: f.weight,
                      textAlign: tx.align ?? 'center',
                      width: tx.w ? `${tx.w}%` : undefined,
                      maxWidth: tx.w && tx.w > 100 ? 'none' : '96%',
                      whiteSpace: 'normal',
                      wordBreak: 'break-word',
                    }}
                    onPointerDown={startDrag('text', tx.id, tx.x, tx.y)}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      setSelectedTextId(tx.id)
                      setSelectedStickerId(null)
                      setSelectedShapeId(null)
                      setEditingTextId(tx.id)
                      setEditingValue(tx.value)
                    }}
                    title={t('messaging.editTextHint', 'Double-cliquez pour modifier')}
                  >
                    {tx.value}
                    {selectedTextId === tx.id && ([
                      { dir: 'nw', cls: styles.chNW },
                      { dir: 'ne', cls: styles.chNE },
                      { dir: 'sw', cls: styles.chSW },
                      { dir: 'se', cls: styles.chSE },
                    ] as const).map(({ dir, cls }) => (
                      <i key={dir} className={`${styles.cornerHandle} ${cls}`} onPointerDown={startResize('text', tx.id, dir)} onClick={(e) => e.stopPropagation()} aria-hidden="true" />
                    ))}
                  </span>
                )
              })}
              {tool === 'text' && showTools && (
                <button
                  type="button"
                  className={styles.textEmojiBtn}
                  style={{ left: `${emojiAnchorText?.x ?? 50}%`, top: `${emojiAnchorText?.y ?? 45}%` }}
                  aria-label={t('messaging.emoji', 'Emoji')}
                  title={t('messaging.emoji', 'Emoji')}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation()
                    const r = e.currentTarget.getBoundingClientRect()
                    const cr = canvasRef.current?.getBoundingClientRect()
                    const centerX = cr ? cr.left + cr.width / 2 : r.left + r.width / 2
                    setTextEmojiPop({ x: centerX, y: r.top, targetId: emojiAnchorText?.id ?? null })
                  }}
                >
                  <WhatsAppEmojiIcon />
                </button>
              )}
              {edit?.emojis.map((st) => (
                <span
                  key={st.id}
                  className={`${styles.stickerOverlay} ${selectedStickerId === st.id ? styles.overlaySelected : ''}`}
                  style={{ left: `${st.x}%`, top: `${st.y}%`, width: `${st.size * 2.4}%`, height: `${st.size * 2.4}%` }}
                  onPointerDown={startDrag('sticker', st.id, st.x, st.y)}
                >
                  {st.kind === 'sticker' ? <img src={st.value} alt="" draggable={false} /> : <span style={{ fontSize: `${clamp(st.size * 4.2, 16, 72)}px` }}>{st.value}</span>}
                  {selectedStickerId === st.id && <i className={styles.resizeHandle} onPointerDown={startResize('sticker', st.id)} aria-hidden="true" />}
                </span>
              ))}
              {edit?.shapes.map((s) => (
                <span
                  key={`hit-${s.id}`}
                  className={`${styles.shapeHit} ${selectedShapeId === s.id ? styles.overlaySelected : ''}`}
                  style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${Math.max(2, s.w)}%`, height: `${Math.max(2, s.h)}%` }}
                  onPointerDown={startDrag('shape', s.id, s.x + s.w / 2, s.y + s.h / 2)}
                  aria-hidden="true"
                />
              ))}
            </div>
          )}
          {current.kind === 'video' && (
            <>
              <VideoPlayer src={current.url} fit="contain" className={styles.videoFrame} style={videoBoxStyle} onMetadata={handleVideoMetadata} />
              {compressingId === current.id && (
                <span className={styles.compressChip} role="status">
                  <Loader2 size={16} className={styles.spin} />
                  {t('messaging.compressingVideo', 'Compression de la vidéo')}… {compressProgress}%
                </span>
              )}
            </>
          )}
          {current.kind === 'audio' && (
            <AudioPlayer
              src={current.url}
              filename={current.name}
              onDuration={(seconds) => setItems((prev) => prev.map((it) => (it.id === current.id && it.duration !== seconds ? { ...it, duration: seconds } : it)))}
            />
          )}
          {current.kind === 'document' && (
            <div className={styles.docPreview}>
              {pdfPreview ? <img src={pdfPreview} alt={current.name} /> : (
                <>
                  <div
                    ref={docBoxRef}
                    className={styles.docRender}
                    style={{ display: docState === 'rendered' ? undefined : 'none' }}
                    aria-label={current.name}
                  />
                  {docState !== 'rendered' && (
                    <>
                      <DocTypeIcon file={current.file} big />
                      <strong>{docState === 'loading' && !pdfError ? t('messaging.documentPreview.generating', 'Génération de l’aperçu…') : t('messaging.documentPreview.unavailable', 'Aucun aperçu disponible')}</strong>
                      <small>{formatSize(current.size)} - {extensionLabel(current.name, current.file.type)}</small>
                    </>
                  )}
                  {docState === 'rendered' && (
                    <small className={styles.docMeta}>{formatSize(current.size)} - {extensionLabel(current.name, current.file.type)}</small>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {!stickerMode && current.kind !== 'audio' && (
        <div className={`${styles.captionArea} ${current.kind === 'document' ? styles.captionAreaDoc : styles.captionAreaMedia}`}>
          {capSel && (
            <div className={styles.captionFormatWrap}>
              <FormatToolbar inline draft={caption} start={capSel.start} end={capSel.end} onApply={applyCaptionFormat} />
            </div>
          )}
          <div className={styles.captionRow}>
            <span className={styles.captionEditWrap}>
              <span className={styles.captionPreview} aria-hidden="true"><FormattedText text={caption} /></span>
            <textarea
              ref={captionRef}
              className={styles.captionTextareaTransparent}
              rows={1}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              onSelect={(e) => { const t = e.currentTarget; setCapSel(t.selectionStart !== t.selectionEnd ? { start: t.selectionStart, end: t.selectionEnd } : null) }}
              onKeyUp={(e) => { const t = e.currentTarget; setCapSel(t.selectionStart !== t.selectionEnd ? { start: t.selectionStart, end: t.selectionEnd } : null) }}
              onMouseUp={(e) => { const t = e.currentTarget; setCapSel(t.selectionStart !== t.selectionEnd ? { start: t.selectionStart, end: t.selectionEnd } : null) }}
              onBlur={() => setCapSel(null)}
              onInput={(e) => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 120)}px` }}
              placeholder={t('messaging.addCaption', 'Ajouter une légende')}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendNow() } }}
            />
            </span>
            {showEmoji === 'caption' && <div className={styles.captionEmoji}><EmojiPicker placement="inline" onPick={(value, kind) => {
              if (kind === 'emoji') setCaption((c) => c + value)
              else updateEdit((ed) => ({ ...ed, emojis: [...ed.emojis, { id: uid(), x: 50, y: 50, value, kind: 'sticker', size: 9 }] }))
              setShowEmoji(null)
            }} onClose={() => setShowEmoji(null)} /></div>}
            {caption.length > 0 && (
              <button
                type="button"
                className={styles.captionClearBtn}
                onClick={() => { setCaption(''); setCapSel(null); captionRef.current?.focus() }}
                aria-label={t('messaging.clearCaption', 'Effacer la légende')}
                title={t('messaging.clearCaption', 'Effacer la légende')}
              >
                <X size={18} strokeWidth={2.4} />
              </button>
            )}
            <button type="button" className={styles.captionEmojiBtn} onClick={() => setShowEmoji(showEmoji === 'caption' ? null : 'caption')} aria-label={t('messaging.emoji', 'Emoji')}><WhatsAppEmojiIcon /></button>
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
              <ViewOnceIcon size={27} />
            </button>
          )}
        </div>
        )}

        <div className={styles.bottomRow}>
          <div className={styles.thumbs}>
            {items.map((item, i) => (
              <button key={item.id} type="button" className={`${styles.thumb} ${i === active ? styles.thumbActive : ''}`} onClick={() => setActive(i)}>
                {item.kind === 'image' ? <img src={item.url} alt={item.name} /> : item.kind === 'video' ? <video src={item.url} preload="metadata" muted /> : item.kind === 'audio' ? <span className={styles.thumbAudio}><Headphones size={26} strokeWidth={2.2} /></span> : <span className={styles.thumbDoc}><DocTypeIcon file={item.file} /><small>{extensionLabel(item.name, item.file.type)}</small></span>}
                <span className={styles.thumbRemove} onClick={(e) => { e.stopPropagation(); removeItem(item.id) }}><X size={14} strokeWidth={2.2} /></span>
              </button>
            ))}
            {!stickerMode && items.length < MAX_ITEMS && (
              <button type="button" className={styles.addThumb} onClick={() => fileRef.current?.click()} aria-label={t('messaging.addMore', 'Ajouter')}><Plus size={24} /></button>
            )}
            <input ref={fileRef} type="file" accept={isDocument ? '*/*' : 'image/*,video/*,audio/*'} multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          </div>
          <div className={styles.sendWrap}>
            {!stickerMode && (
              <button type="button" className={styles.scheduleBtn} onClick={() => setShowSchedule(true)} title={t('messaging.schedule.title', 'Planifier un message')} aria-label={t('messaging.schedule.title', 'Planifier un message')}>
                <Clock size={27} strokeWidth={1.8} />
              </button>
            )}
            <button type="button" className={styles.sendBtn} onClick={() => void sendNow()} disabled={busy} aria-label={t('messaging.send', 'Envoyer')}>
              {busy ? <Loader2 size={25} className={styles.spin} /> : <Send size={25} />}
              {items.length > 1 && <span className={styles.sendBadge} aria-hidden="true">{items.length}</span>}
            </button>
          </div>
        </div>
      </div>

      {textEmojiPop && (
        <>
          <div className={styles.textEmojiBackdrop} onClick={() => setTextEmojiPop(null)} aria-hidden="true" />
          <div
            className={styles.textEmojiPop}
            style={{
              left: Math.min(Math.max(textEmojiPop.x - 320, 8), Math.max(8, window.innerWidth - 648)),
              // Au-dessus de la boîte de texte si la place le permet, sinon juste en dessous du bouton.
              top: textEmojiPop.y > 470 ? textEmojiPop.y - 452 : textEmojiPop.y + 50,
            }}
          >
            <EmojiPicker
              placement="inline"
              mode="emoji"
              onPick={(value, kind) => {
                if (kind === 'emoji') {
                  if (textEmojiPop.targetId) {
                    if (textEmojiPop.targetId === editingTextId) {
                      setEditingValue((v) => v + value)
                      setTimeout(() => editingInputRef.current?.focus(), 0)
                    } else updateEdit((ed) => ({ ...ed, texts: ed.texts.map((txt) => txt.id === textEmojiPop.targetId ? { ...txt, value: txt.value + value } : txt) }))
                  } else {
                    setTextValue((v) => v + value)
                  }
                } else {
                  const anchor = textEmojiPop.targetId ? current?.edit?.texts.find((txt) => txt.id === textEmojiPop.targetId) : undefined
                  updateEdit((ed) => ({ ...ed, emojis: [...ed.emojis, { id: uid(), x: anchor?.x ?? 50, y: anchor?.y ?? 45, value, kind: 'sticker', size: 9 }] }))
                }
                setTextEmojiPop(null)
              }}
              onClose={() => setTextEmojiPop(null)}
            />
          </div>
        </>
      )}

      {videoReject && (
        <div
          className={styles.hdAlertBackdrop}
          onClick={dismissVideoReject}
        >
          <div className={styles.hdAlertCard} role="alertdialog" aria-modal="true" aria-label={t('messaging.videoTooLargeTitle', 'Vidéo trop volumineuse')} onClick={(e) => e.stopPropagation()}>
            <h3>{t('messaging.videoTooLargeTitle', 'Vidéo trop volumineuse')}</h3>
            <p>{videoReject === 'heavy'
              ? t('messaging.videoTooLargeHeavy', 'Ce fichier vidéo est trop lourd pour être compressé (limite d’envoi : 30 Mo). Essayez une vidéo plus courte ou plus légère.')
              : t('messaging.videoCompressFailed', 'La compression n’a pas permis de passer sous la limite de 30 Mo. Cette vidéo ne peut pas être envoyée.')}</p>
            <button
              type="button"
              className={styles.hdAlertOk}
              onClick={dismissVideoReject}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {hdAlert && (
        <div className={styles.hdAlertBackdrop} onClick={() => setHdAlert(null)}>
          <div className={styles.hdAlertCard} role="alertdialog" aria-modal="true" aria-label={t('messaging.hd.impossibleTitle', 'Impossible de passer en HD')} onClick={(e) => e.stopPropagation()}>
            <h3>{t('messaging.hd.impossibleTitle', 'Impossible de passer en HD')}</h3>
            <p>{hdAlert === 'already'
              ? t('messaging.hd.alreadyHd', 'Cette image est déjà en haute définition.')
              : t('messaging.hd.degraded', 'Cette image est trop dégradée pour être convertie en haute définition.')}</p>
            <button type="button" className={styles.hdAlertOk} onClick={() => setHdAlert(null)}>{t('messaging.hd.ok', 'OK')}</button>
          </div>
        </div>
      )}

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
