'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoaderCircle, Minus, Plus, RotateCcw } from 'lucide-react'
import Modal from '../ui/Modal'

export type MediaVariant = 'avatar' | 'cover'

type Props = {
  file: File | null
  variant: MediaVariant
  onCancel: () => void
  onApply: (file: File) => void
}

type Offset = { x: number; y: number }

const OUTPUT: Record<MediaVariant, { width: number; height: number }> = {
  avatar: { width: 512, height: 512 },
  cover: { width: 1600, height: 560 },
}

/**
 * Recadrage d'image avant envoi : le cadre est calculé dans la zone de
 * prévisualisation, l'image peut être déplacée et zoomée, et seul le contenu
 * du cadre est exporté vers un fichier prêt à téléverser.
 */
export default function MediaCropModal({ file, variant, onCancel, onApply }: Props) {
  const { t } = useTranslation()
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 })
  const [viewport, setViewport] = useState({ width: 640, height: 320 })
  const [busy, setBusy] = useState(false)
  const viewportRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ x: number; y: number; offset: Offset } | null>(null)
  const objectUrlRef = useRef<string | null>(null)

  useEffect(() => {
    if (!file) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setImage(null)
    setZoom(1)
    setOffset({ x: 0, y: 0 })
    const url = URL.createObjectURL(file)
    objectUrlRef.current = url
    const img = new Image()
    img.onload = () => setImage(img)
    img.src = url
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
  }, [file])

  useEffect(() => {
    const node = viewportRef.current
    if (!node) return
    const measure = () => {
      const rect = node.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setViewport({ width: rect.width, height: rect.height })
      }
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [variant])

  const frame = useMemo(() => {
    if (variant === 'avatar') {
      const size = Math.min(viewport.width, viewport.height) * 0.82
      return { width: size, height: size }
    }
    const width = viewport.width * 0.92
    return { width, height: width / (OUTPUT.cover.width / OUTPUT.cover.height) }
  }, [variant, viewport])

  const baseScale = image
    ? Math.max(frame.width / image.naturalWidth, frame.height / image.naturalHeight)
    : 1
  const scale = baseScale * zoom

  const clampOffset = useCallback((next: Offset): Offset => {
    if (!image) return next
    const displayedWidth = image.naturalWidth * scale
    const displayedHeight = image.naturalHeight * scale
    const maxX = Math.max(0, (displayedWidth - frame.width) / 2)
    const maxY = Math.max(0, (displayedHeight - frame.height) / 2)
    return {
      x: Math.min(maxX, Math.max(-maxX, next.x)),
      y: Math.min(maxY, Math.max(-maxY, next.y)),
    }
  }, [image, scale, frame])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOffset((current) => clampOffset(current))
  }, [clampOffset])

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!image) return
    dragRef.current = { x: event.clientX, y: event.clientY, offset }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || !image) return
    setOffset(clampOffset({
      x: drag.offset.x + (event.clientX - drag.x),
      y: drag.offset.y + (event.clientY - drag.y),
    }))
  }

  const onPointerUp = () => { dragRef.current = null }

  const apply = () => {
    if (!image) return
    setBusy(true)
    try {
      const sourceWidth = frame.width / scale
      const sourceHeight = frame.height / scale
      const sourceX = (image.naturalWidth - sourceWidth) / 2 - offset.x / scale
      const sourceY = (image.naturalHeight - sourceHeight) / 2 - offset.y / scale
      const size = OUTPUT[variant]
      const canvas = document.createElement('canvas')
      canvas.width = size.width
      canvas.height = size.height
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, size.width, size.height)
      ctx.drawImage(
        image,
        sourceX, sourceY, sourceWidth, sourceHeight,
        0, 0, size.width, size.height,
      )
      canvas.toBlob((blob) => {
        if (!blob) return
        const name = file?.name.replace(/\.[^.]+$/, '') || 'medisecours-image'
        onApply(new File([blob], `${name}-${variant}.jpg`, { type: 'image/jpeg' }))
      }, 'image/jpeg', 0.92)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      isOpen={Boolean(file)}
      onClose={onCancel}
      title={t(variant === 'avatar' ? 'mediaCrop.avatarTitle' : 'mediaCrop.coverTitle')}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => { setZoom(1); setOffset({ x: 0, y: 0 }) }}
            className="inline-flex min-h-10 items-center gap-2 rounded-[3px] border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-white/15 dark:text-white/70"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />{t('mediaCrop.reset')}
          </button>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onCancel} className="min-h-10 rounded-[3px] px-3 text-xs font-semibold text-slate-500 transition hover:bg-slate-50 dark:text-white/70 dark:hover:bg-white/5">
              {t('mediaCrop.cancel')}
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={!image || busy}
              className="inline-flex min-h-10 items-center gap-2 rounded-[3px] bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#173A67] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              {t('mediaCrop.apply')}
            </button>
          </div>
        </div>
      }
    >
      <p className="text-xs leading-5 text-slate-500 dark:text-white/60">{t('mediaCrop.help')}</p>
      <div
        ref={viewportRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`relative mx-auto mt-4 w-full touch-none select-none overflow-hidden rounded-[4px] bg-[#0B1A33] ${image ? 'cursor-grab active:cursor-grabbing' : ''}`}
        style={{ height: variant === 'avatar' ? 340 : 260 }}
      >
        {!image ? (
          <div className="absolute inset-0 grid place-items-center text-xs text-white/60">
            <LoaderCircle className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <>
            <div className="absolute inset-0 grid place-items-center">
              <img
                src={image.src}
                alt=""
                draggable={false}
                className="pointer-events-none max-w-none"
                style={{
                  width: image.naturalWidth * scale,
                  height: image.naturalHeight * scale,
                  transform: `translate(${offset.x}px, ${offset.y}px)`,
                }}
              />
            </div>
            <div
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border-2 border-white/90 shadow-[0_0_0_9999px_rgba(5,15,30,0.6)]"
              style={{ width: frame.width, height: frame.height }}
            />
          </>
        )}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Minus className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <input
          type="range"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(event) => {
            const next = Number(event.target.value)
            setZoom(next)
            setOffset((current) => clampOffset(current))
          }}
          aria-label={t('mediaCrop.zoom')}
          className="h-1.5 w-full cursor-pointer accent-[#0F8A6D]"
        />
        <Plus className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <span className="w-10 shrink-0 text-right text-[11px] font-semibold tabular-nums text-slate-500 dark:text-white/60">
          {Math.round(zoom * 100)}%
        </span>
      </div>
    </Modal>
  )
}
