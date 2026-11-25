'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Check, Eye, FileImage, FileText, Loader2, Trash2, UploadCloud, X,
} from 'lucide-react'
import DocumentPreviewModal from '@/components/documents/DocumentPreviewModal'
import { formatSize } from './ui'
import { DOCUMENT_TYPES, REQUIRED_DOCUMENT_TYPES } from './types'

const ACCEPTED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 5_242_880

type PendingFile = {
  id: string
  file: File
  type: string
  error: string | null
  progress: number
  status: 'ready' | 'uploading' | 'done' | 'error'
}

function fileKind(file: File): 'image' | 'pdf' | 'other' {
  const name = file.name.toLowerCase()
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/.test(name)) return 'image'
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  return 'other'
}

export default function DocumentDropzone({
  existingTypes = [],
  onUpload,
  onUploaded,
  disabled = false,
  types = DOCUMENT_TYPES,
  requiredTypes = REQUIRED_DOCUMENT_TYPES,
  maxBytes = MAX_BYTES,
}: {
  existingTypes?: string[]
  onUpload: (file: File, type: string, onProgress: (percent: number) => void) => Promise<void>
  onUploaded?: () => void
  disabled?: boolean
  types?: readonly string[]
  requiredTypes?: readonly string[]
  maxBytes?: number
}) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [files, setFiles] = useState<PendingFile[]>([])
  const [dragging, setDragging] = useState(false)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const defaultType = useCallback((used: string[]) => {
    const taken = new Set([...existingTypes, ...used])
    return requiredTypes.find((type) => !taken.has(type)) ?? 'AUTRE'
  }, [existingTypes, requiredTypes])

  const addFiles = useCallback((incoming: FileList | File[]) => {
    const list = Array.from(incoming)
    if (list.length === 0) return
    setFiles((current) => {
      const next = [...current]
      const used = next.map((item) => item.type)
      for (const file of list) {
        const validType = ACCEPTED.includes(file.type) || (file.type === '' && /\.(pdf|jpe?g|png|webp)$/i.test(file.name))
        const error = !validType
          ? t('verification.drop.badType')
          : file.size > maxBytes || file.size === 0
            ? t('verification.drop.tooLarge', { max: Math.round(maxBytes / 1024 / 1024) })
            : null
        const type = defaultType(used)
        used.push(type)
        next.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          file, type, error, progress: 0, status: 'ready',
        })
      }
      return next
    })
  }, [defaultType, maxBytes, t])

  const update = (id: string, patch: Partial<PendingFile>) => {
    setFiles((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const uploadAll = async () => {
    const ready = files.filter((item) => item.status === 'ready' && !item.error)
    if (ready.length === 0) return
    setBusy(true)
    for (const item of ready) {
      update(item.id, { status: 'uploading', progress: 4 })
      try {
        await onUpload(item.file, item.type, (percent) => update(item.id, { progress: Math.min(99, Math.max(4, percent)) }))
        update(item.id, { status: 'done', progress: 100 })
      } catch {
        update(item.id, { status: 'error', progress: 0 })
      }
    }
    setBusy(false)
    const uploaded = ready.filter((item) => files.find((current) => current.id === item.id)?.status !== 'error')
    if (uploaded.length > 0) onUploaded?.()
    setFiles((current) => current.filter((item) => item.status !== 'done'))
  }

  const preview = files.find((item) => item.id === previewId)
  const readyCount = files.filter((item) => item.status === 'ready' && !item.error).length
  const kinds = useMemo(() => ({ image: files.filter((f) => fileKind(f.file) === 'image').length, pdf: files.filter((f) => fileKind(f.file) === 'pdf').length }), [files])

  return (
    <div>
      <div
        onDragEnter={(event) => { event.preventDefault(); if (!disabled) setDragging(true) }}
        onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true) }}
        onDragLeave={(event) => { event.preventDefault(); if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false) }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          if (!disabled) addFiles(event.dataTransfer.files)
        }}
        className={`group relative overflow-hidden rounded-md border-2 border-dashed text-center transition-all duration-300 ${dragging
          ? 'border-mint-500 bg-mint-50/80 shadow-[0_0_0_6px_rgba(15,138,109,0.08)] dark:bg-mint-500/10'
          : 'border-slate-300 bg-gradient-to-b from-slate-50/90 to-white hover:border-mint-400 hover:from-mint-50/40 dark:border-white/15 dark:from-white/5 dark:to-transparent dark:hover:border-mint-500/50'
          } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="flex w-full flex-col items-center gap-2 px-5 py-7 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mint-500/50"
        >
          <span className={`flex h-12 w-12 items-center justify-center rounded-md border shadow-sm transition-transform duration-300 group-hover:-translate-y-0.5 ${dragging
            ? 'border-mint-300 bg-mint-500 text-white'
            : 'border-slate-200 bg-white text-[#0F2C52] dark:border-white/10 dark:bg-white/10 dark:text-mint-300'}`}>
            <UploadCloud className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold text-[#0F2C52] dark:text-white">
            {dragging ? t('verification.drop.active') : t('verification.drop.title')}
          </span>
          <span className="max-w-md text-[11px] leading-4 text-slate-500 dark:text-slate-400">
            {t('verification.drop.hint')}
          </span>
          <span className="mt-1 inline-flex items-center gap-1.5 rounded-sm border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-[#0F2C52] shadow-sm transition group-hover:border-mint-300 group-hover:text-emerald-700 dark:border-white/10 dark:bg-white/5 dark:text-white">
            {t('verification.drop.browse')}
          </span>
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED.join(',')}
          className="sr-only"
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </div>

      {files.length > 0 ? (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {t('verification.drop.selected')} · {t('verification.drop.added', { count: files.length })}
              {kinds.image > 0 ? <span className="ml-2 font-normal text-slate-400">{kinds.image} image{kinds.image > 1 ? 's' : ''}</span> : null}
              {kinds.pdf > 0 ? <span className="ml-2 font-normal text-slate-400">{kinds.pdf} PDF</span> : null}
            </p>
            <button type="button" disabled={busy} onClick={() => setFiles([])}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 transition hover:text-red-600 disabled:opacity-50">
              <Trash2 className="h-3 w-3" aria-hidden="true" />{t('verification.drop.clear')}
            </button>
          </div>
          <div className="space-y-2">
            {files.map((item) => {
              const Icon = fileKind(item.file) === 'image' ? FileImage : FileText
              return (
                <div key={item.id} className={`rounded-sm border px-3 py-2.5 transition ${item.error || item.status === 'error'
                  ? 'border-red-200 bg-red-50/60 dark:border-red-500/25 dark:bg-red-500/5'
                  : item.status === 'done'
                    ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/25 dark:bg-emerald-500/5'
                    : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/5'}`}>
                  <div className="flex items-center gap-3">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm ${item.status === 'done' ? 'bg-emerald-500 text-white' : 'bg-[#0F2C52]/[0.07] text-[#0F2C52] dark:bg-white/10 dark:text-mint-300'}`}>
                      {item.status === 'done' ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" aria-hidden="true" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800 dark:text-white">{item.file.name}</p>
                      <p className="text-[10px] text-slate-500">{formatSize(item.file.size)}</p>
                    </div>
                    <button type="button" disabled={busy} onClick={() => setPreviewId(item.id)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-slate-500 transition hover:bg-slate-100 hover:text-[#0F2C52] disabled:opacity-50 dark:hover:bg-white/10 dark:hover:text-white"
                      aria-label={t('verification.drop.preview')} title={t('verification.drop.preview')}>
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" disabled={busy} onClick={() => setFiles((current) => current.filter((f) => f.id !== item.id))}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-500/10"
                      aria-label={t('verification.drop.remove')} title={t('verification.drop.remove')}>
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <select
                      value={item.type}
                      disabled={busy}
                      onChange={(event) => update(item.id, { type: event.target.value })}
                      className="h-8 min-w-0 flex-1 rounded-sm border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white"
                    >
                      {types.map((type) => (
                        <option key={type} value={type}>{t(`verification.docTypes.${type}`)}</option>
                      ))}
                    </select>
                    {item.status === 'uploading' ? (
                      <span className="inline-flex min-w-[90px] items-center justify-center gap-1.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />{item.progress}%
                      </span>
                    ) : null}
                    {item.status === 'done' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <Check className="h-3 w-3" aria-hidden="true" />OK
                      </span>
                    ) : null}
                  </div>
                  {item.error ? <p className="mt-1.5 text-[10px] font-medium text-red-600 dark:text-red-300">{item.error}</p> : null}
                  {item.status === 'uploading' ? (
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#0F8A6D] to-emerald-400 transition-all duration-300" style={{ width: `${item.progress}%` }} />
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
          <button
            type="button"
            disabled={busy || readyCount === 0}
            onClick={() => void uploadAll()}
            className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-sm bg-[#0F2C52] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0a2444] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-[#0F2C52] dark:hover:bg-slate-100"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UploadCloud className="h-4 w-4" aria-hidden="true" />}
            {busy ? t('verification.drop.uploading') : t('verification.drop.uploadAll')}
            {!busy && readyCount > 0 ? ` · ${readyCount}` : null}
          </button>
        </div>
      ) : null}

      <DocumentPreviewModal
        open={Boolean(preview)}
        onClose={() => setPreviewId(null)}
        file={preview?.file ?? null}
        fileName={preview?.file.name ?? null}
        mimeType={preview?.file.type ?? null}
        title={preview ? t(`verification.docTypes.${preview.type}`, { defaultValue: preview.file.name }) : undefined}
      />
    </div>
  )
}
