'use client'

/** Carte de document WhatsApp : aperçu première page, type, pages, poids et téléchargement. */

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, FileArchive, FileSpreadsheet, FileText, Image as ImageIcon, Presentation } from 'lucide-react'
import api from '@/api/axios'
import type { ChatMessage } from '@/hooks/useMessaging'

function fileMeta(name?: string, mime?: string) {
  const ext = (name?.split('.').pop() || mime?.split('/').pop() || 'DOC').toUpperCase().slice(0, 5)
  if (['PDF'].includes(ext) || mime === 'application/pdf') return { ext: 'PDF', color: '#d92d20', Icon: FileText }
  if (['XLS', 'XLSX', 'CSV', 'ODS'].includes(ext)) return { ext, color: '#1e8e5a', Icon: FileSpreadsheet }
  if (['DOC', 'DOCX', 'ODT', 'RTF', 'TXT', 'MD'].includes(ext)) return { ext, color: '#2f6fd0', Icon: FileText }
  if (['PPT', 'PPTX', 'ODP'].includes(ext)) return { ext, color: '#d97706', Icon: Presentation }
  if (['ZIP', 'RAR', '7Z', 'TAR', 'GZ'].includes(ext)) return { ext, color: '#64748b', Icon: FileArchive }
  if (mime?.startsWith('image/')) return { ext, color: '#7c5ce7', Icon: ImageIcon }
  return { ext, color: '#54656f', Icon: FileText }
}

function sizeLabel(size?: number) {
  if (!size) return ''
  if (size >= 1024 * 1024) return `${(size / 1048576).toFixed(1).replace('.', ',')} Mo`
  if (size < 1024) return `${size} o`
  return `${Math.round(size / 1024)} Ko`
}

type ThumbEntry = { thumb: string; pages?: number }
const thumbCache = new Map<string, ThumbEntry>()
const thumbInflight = new Map<string, Promise<ThumbEntry | null>>()
const thumbFailed = new Set<string>()
let thumbChain: Promise<unknown> = Promise.resolve()
let pdfWorkerReady = false

/** Génère l'aperçu une vignette à la fois (dédupliqué, sans réessais en boucle). */
function fetchThumb(url: string): Promise<ThumbEntry | null> {
  const cached = thumbCache.get(url)
  if (cached) return Promise.resolve(cached)
  if (thumbFailed.has(url)) return Promise.resolve(null)
  const existing = thumbInflight.get(url)
  if (existing) return existing
  const task = thumbChain.then(async () => {
    try {
      const res = await api.get(url, { responseType: 'blob', timeout: 180000 })
      const data = new Uint8Array(await (res.data as Blob).arrayBuffer())
      const pdfjs: any = await import('pdfjs-dist')
      ensurePdfWorker(pdfjs)
      const pdf = await pdfjs.getDocument({ data }).promise
      const page = await pdf.getPage(1)
      const baseViewport = page.getViewport({ scale: 1 })
      const scale = 640 / Math.max(1, baseViewport.width)
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) { await pdf.destroy?.(); thumbFailed.add(url); return null }
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx, canvas, viewport }).promise
      const entry: ThumbEntry = { thumb: canvas.toDataURL('image/jpeg', 0.72), pages: pdf.numPages }
      thumbCache.set(url, entry)
      await pdf.destroy?.()
      return entry
    } catch {
      thumbFailed.add(url)
      return null
    }
  })
  thumbChain = task.catch(() => {})
  thumbInflight.set(url, task)
  void task.finally(() => thumbInflight.delete(url))
  return task
}

function ensurePdfWorker(pdfjs: any) {
  if (pdfWorkerReady) return
  pdfWorkerReady = true
  try {
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs'
  } catch { /* repli sans worker */ }
}

export default function DocumentCard({ message, onOpen }: { message: ChatMessage; onOpen?: () => void }) {
  const { t } = useTranslation()
  const url = message.media?.contentUrl ?? message.media?.['@id'] ?? ''
  const name = message.media?.originalName ?? message.contenu ?? t('messaging.document', 'Document')
  const mime = message.media?.mimeType ?? undefined
  const size = message.media?.size ?? Number(message.payload?.size ?? 0)
  const storedPreview = message.payload?.previewUrl as string | undefined
  const directPreview = mime?.startsWith('image/') ? url : storedPreview
  const [thumb, setThumb] = useState<string | undefined>(directPreview)
  const [genPages, setGenPages] = useState<number | undefined>(undefined)
  const { ext, color, Icon } = fileMeta(name, mime)
  const isPdf = ext === 'PDF' || mime === 'application/pdf'
  const pages = (message.payload?.pages as number | null | undefined) ?? message.media?.pages ?? genPages
  const parts = [pages ? `${pages} ${t('messaging.pages', 'pages')}` : null, ext, sizeLabel(size)].filter(Boolean)

  useEffect(() => {
    if (!isPdf || !url || directPreview) return undefined
    let cancelled = false
    void fetchThumb(url).then((entry) => {
      if (!cancelled && entry) { setThumb(entry.thumb); if (entry.pages) setGenPages(entry.pages) }
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, isPdf])

  return (
    <div
      onClick={onOpen}
      title={name}
      style={{ minWidth: 260, width: '100%', cursor: onOpen ? 'pointer' : 'default' }}
    >
      {thumb && (
        <img
          src={thumb}
          alt=""
          style={{ display: 'block', width: '100%', height: 168, objectFit: 'cover', objectPosition: 'top center', borderRadius: '6px 6px 0 0', background: '#fff' }}
        />
      )}
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 12, width: '100%',
          background: thumb ? '#f0f2f5' : 'transparent',
          borderRadius: thumb ? '0 0 6px 6px' : 6,
          padding: thumb ? '12px 14px' : '2px 2px 2px',
          color: '#111b21',
        }}
      >
        <span
          style={{
            width: 42, height: 46, borderRadius: 5, flexShrink: 0,
            background: isPdf ? color : `${color}18`,
            color: isPdf ? '#fff' : color,
            display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative',
          }}
        >
          <Icon size={26} />
          {!isPdf && <small style={{ position: 'absolute', bottom: 2, fontSize: 8, fontWeight: 800 }}>{ext.slice(0, 4)}</small>}
        </span>
        <span style={{ minWidth: 0, flex: 1 }}>
          <strong style={{ display: 'block', fontSize: 14, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</strong>
          <small style={{ display: 'block', color: '#667781', fontSize: 12, marginTop: 3, whiteSpace: 'nowrap' }}>{parts.join(' · ')}</small>
        </span>
        {url && (
          <a
            href={url}
            download={name}
            onClick={(e) => e.stopPropagation()}
            title={t('messaging.download', 'Télécharger')}
            aria-label={t('messaging.download', 'Télécharger')}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 38, height: 38, borderRadius: '50%', color: '#54656f', flexShrink: 0, textDecoration: 'none' }}
          >
            <Download size={21} />
          </a>
        )}
      </div>
    </div>
  )
}
