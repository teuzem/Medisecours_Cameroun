'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ImagePlus, Loader2, RotateCcw, CircleAlert, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const MAX_BYTES = 3 * 1024 * 1024
const MIN_RATIO = 4 / 3

/** Zone de dépôt de la couverture : contrôle du format paysage, aperçu
 *  immédiat et remplacement. L'image est envoyée au backend après validation. */
export default function CoverDropzone({
  value,
  uploading,
  onFile,
  onRemove,
}: {
  value: string | null
  uploading: boolean
  onFile: (file: File) => void
  onRemove?: () => void
}) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const accept = useCallback((file?: File | null) => {
    if (!file) return
    setError(null)
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError(t('stories.coverBadFormat'))
      return
    }
    if (file.size > MAX_BYTES) {
      setError(t('stories.coverTooLarge'))
      return
    }
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      if (image.naturalWidth / image.naturalHeight < MIN_RATIO) {
        URL.revokeObjectURL(url)
        setError(t('stories.coverLandscape'))
        return
      }
      if (preview) URL.revokeObjectURL(preview)
      setPreview(url)
      onFile(file)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      setError(t('stories.coverBadFormat'))
    }
    image.src = url
  }, [onFile, preview, t])

  const shown = preview ?? value

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => accept(e.target.files?.[0])}
      />
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          accept(e.dataTransfer.files?.[0])
        }}
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click() }}
        className={`story-cover-drop relative flex h-[190px] w-full cursor-pointer flex-col items-center justify-center overflow-hidden border-2 border-dashed transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 ${
          dragging ? 'border-[#3085A2] bg-[#EAF5F8]' : shown ? 'border-transparent bg-[#EAF5F8]' : 'border-[#C8D7E0] bg-[#F8FAFB] hover:border-[#3085A2] hover:bg-[#F1F8FA]'
        }`}
      >
        {shown ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shown} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute inset-0 bg-gradient-to-t from-[#08131f]/70 via-transparent to-transparent" />
            <span className="absolute bottom-3 left-3 rounded-sm bg-white/90 px-2 py-1 text-[10px] font-bold text-[#102237]">
              16:9 · {t('stories.coverHint')}
            </span>
            {uploading && <span className="absolute inset-0 flex items-center justify-center bg-white/50"><Loader2 className="h-6 w-6 animate-spin text-[#1A3958]" /></span>}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                if (preview) { URL.revokeObjectURL(preview); setPreview(null) }
                onRemove?.()
              }}
              className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center bg-white/90 text-[#B3261E] hover:bg-white"
              title={t('stories.coverRemove')}
            >
              <X className="h-4 w-4" />
            </button>
          </>
        ) : (
          <>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#3085A2] shadow-sm">
              <ImagePlus className="h-5 w-5" />
            </span>
            <span className="mt-3 text-[13px] font-bold text-[#102237]">{t('stories.coverDrop')}</span>
            <span className="mt-1 text-[11px] text-[#8AA0B4]">{t('stories.coverHint')} · 16:9</span>
          </>
        )}
      </div>
      {error && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#B3261E]">
          <CircleAlert className="h-3.5 w-3.5" /> {error}
          <button type="button" onClick={() => setError(null)} className="ml-auto"><RotateCcw className="h-3 w-3" /></button>
        </p>
      )}
    </div>
  )
}
