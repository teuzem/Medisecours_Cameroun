'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Contrast,
  Loader2,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react'

type ImageViewerProps = {
  /** URL du document image (clichés radio, compte-rendu scanné…). */
  src: string
  alt: string
}

function ToolButton({
  icon: Icon,
  label,
  onClick,
  active = false,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={`grid h-9 w-9 place-items-center rounded-lg border transition ${
        active
          ? 'border-emerald-500 bg-emerald-600 text-white'
          : 'border-white/15 bg-white/10 text-white/80 hover:bg-white/20 hover:text-white'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  )
}

/**
 * Visionneuse d'images façon PACS : zoom, rotation, contraste et
 * luminosité (filtres), inversion noir/blanc pour les clichés, tout
 * côté client - aucune dépendance DICOM serveur.
 */
export default function ImageViewer({ src, alt }: ImageViewerProps) {
  const { t } = useTranslation()
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [invert, setInvert] = useState(false)
  const [contrast, setContrast] = useState(1)
  const [brightness, setBrightness] = useState(1)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [prevSrc, setPrevSrc] = useState(src)

  // Réinitialise les réglages si le document change (ajustement pendant le rendu).
  if (prevSrc !== src) {
    setPrevSrc(src)
    setFailed(false)
    setLoaded(false)
    setZoom(1)
    setRotation(0)
    setInvert(false)
    setContrast(1)
    setBrightness(1)
  }

  if (failed) return null

  const filter = [
    invert ? 'invert(1)' : '',
    `contrast(${contrast.toFixed(2)})`,
    `brightness(${brightness.toFixed(2)})`,
  ].filter(Boolean).join(' ')

  const reset = () => {
    setZoom(1)
    setRotation(0)
    setInvert(false)
    setContrast(1)
    setBrightness(1)
  }

  return (
    <figure className="overflow-hidden rounded-xl border border-white/10 bg-[#05070D]">
      <div className="relative flex h-72 w-full items-center justify-center overflow-hidden sm:h-96">
        {!loaded ? (
          <Loader2 className="h-6 w-6 animate-spin text-white/50" aria-hidden="true" />
        ) : null}
        <img
          src={src}
          alt={alt}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          draggable={false}
          className="max-h-full max-w-full select-none object-contain transition-transform duration-150"
          style={{
            transform: `scale(${zoom}) rotate(${rotation}deg)`,
            filter,
          }}
        />
      </div>
      <figcaption className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-[#0B0F1A] px-3 py-2">
        <ToolButton icon={ZoomIn} label={t('personnel.imagerie.viewer.zoomIn')} onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))} />
        <ToolButton icon={ZoomOut} label={t('personnel.imagerie.viewer.zoomOut')} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} />
        <ToolButton icon={RotateCw} label={t('personnel.imagerie.viewer.rotate')} onClick={() => setRotation((r) => (r + 90) % 360)} />
        <ToolButton icon={Contrast} label={t('personnel.imagerie.viewer.invert')} onClick={() => setInvert((v) => !v)} active={invert} />
        <ToolButton icon={RotateCcw} label={t('personnel.imagerie.viewer.reset')} onClick={reset} />
        <label className="ml-auto flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-white/45">
          {t('personnel.imagerie.viewer.contraste')}
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.05}
            value={contrast}
            onChange={(event) => setContrast(Number(event.target.value))}
            className="h-1 w-20 accent-emerald-400"
            aria-label={t('personnel.imagerie.viewer.contraste')}
          />
        </label>
        <label className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-white/45">
          {t('personnel.imagerie.viewer.luminosite')}
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.05}
            value={brightness}
            onChange={(event) => setBrightness(Number(event.target.value))}
            className="h-1 w-20 accent-emerald-400"
            aria-label={t('personnel.imagerie.viewer.luminosite')}
          />
        </label>
      </figcaption>
    </figure>
  )
}
