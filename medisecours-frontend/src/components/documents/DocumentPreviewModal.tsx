'use client'

/**
 * Aperçu temps réel universel de documents, quel que soit leur type.
 *
 * - PDF            : visionneuse native du navigateur (objet embarqué)
 * - Images         : rendu immédiat (iso, geste de zoom natif)
 * - Vidéo / audio  : lecteur HTML5 avec les en-têtes Range de l'API
 * - CSV            : tableau HTML (parsing complet, guillemets gérés)
 * - JSON           : JSON formaté
 * - Markdown       : rendu structuré (titres, listes, gras, italique, code)
 * - Texte / XML    : texte brut paginé
 * - Word (.docx)   : rendu fidèle via docx-preview
 * - Excel (.xlsx)  : feuilles rendues en tableaux via SheetJS
 * - Autres types   : métadonnées + téléchargement
 *
 * Édition : le composant n'affiche les commandes d'édition que si l'appelant
 * les fournit dans `toolbar`, après vérification des droits (auteur/uploader
 * et document non signé). Les documents scellés du dossier médical sont
 * immuables : ils affichent un badge « signé, lecture seule ».
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  Download,
  ExternalLink,
  File,
  FileAudio,
  FileSpreadsheet,
  FileText,
  FileVideo,
  FileImage,
  FileArchive,
  FileCode2,
  FileType2,
  Loader2,
  LockKeyhole,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'

export type DocumentPreviewModalProps = {
  open: boolean
  onClose: () => void
  /** Nom affiché (ex: "bulletin-2511.pdf"). Déduit de l'URL si absent. */
  fileName?: string | null
  /** MIME type, si connu (sinon déduit du contenu/extension). */
  mimeType?: string | null
  /** URL distante authentifiée (téléchargée en blob via axios). */
  src?: string | null
  /** Fichier local (prévisualisation de composition avant signature). */
  file?: File | Blob | null
  /** Document scellé (signé) : badge « lecture seule », jamais d'édition. */
  signed?: boolean
  /** Commandes d'édition, rendues uniquement si les droits sont vérifiés par l'appelant. */
  toolbar?: ReactNode
  title?: string
}

type DocKind =
  | 'pdf'
  | 'image'
  | 'video'
  | 'audio'
  | 'csv'
  | 'json'
  | 'markdown'
  | 'text'
  | 'docx'
  | 'xlsx'
  | 'unknown'

const MAX_CSV_ROWS = 300
const MAX_CSV_COLS = 24
const MAX_XLSX_ROWS = 300

function extensionOf(name: string): string {
  const clean = name.split('?')[0].split('#')[0]
  const dot = clean.lastIndexOf('.')
  return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : ''
}

function kindFor(mime: string, ext: string): DocKind {
  const m = mime.toLowerCase()
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico'].includes(ext)) return 'image'
  if (m.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v'].includes(ext)) return 'video'
  if (m.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext)) return 'audio'
  if (m === 'text/csv' || m === 'application/csv' || ext === 'csv') return 'csv'
  if (m === 'application/json' || ext === 'json') return 'json'
  if (m === 'text/markdown' || ext === 'md' || ext === 'markdown') return 'markdown'
  if (
    m.includes('wordprocessingml') ||
    ext === 'docx'
  ) {
    return 'docx'
  }
  if (
    m.includes('spreadsheetml') ||
    m === 'application/vnd.ms-excel' ||
    ext === 'xlsx' ||
    ext === 'xls'
  ) {
    return 'xlsx'
  }
  if (
    m.startsWith('text/') ||
    ['txt', 'log', 'xml', 'yml', 'yaml', 'hl7', 'css', 'html', 'svg-xml', 'ini', 'env', 'sh'].includes(ext)
  ) {
    return 'text'
  }
  return 'unknown'
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '-'
  const units = ['o', 'Ko', 'Mo', 'Go']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

/** Parseur CSV (guillemets, champs échappés, BOM). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let current: string[] = []
  let field = ''
  let inQuotes = false
  let i = 0
  const input = text.replace(/^﻿/, '')
  while (i < input.length) {
    const ch = input[i]
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        i += 1
        continue
      }
      field += ch
      i += 1
      continue
    }
    if (ch === '"') {
      inQuotes = true
      i += 1
      continue
    }
    if (ch === ',' || ch === ';' || ch === '\t') {
      current.push(field)
      field = ''
      i += 1
      continue
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i += 1
      current.push(field)
      field = ''
      if (current.some((cell) => cell.trim() !== '') || current.length > 1) {
        rows.push(current)
      }
      current = []
      i += 1
      continue
    }
    field += ch
    i += 1
  }
  if (field !== '' || current.length > 0) {
    current.push(field)
    rows.push(current)
  }
  return rows
}

function KindIcon({ kind }: { kind: DocKind }) {
  const cls = 'h-5 w-5 text-[#14735A] dark:text-emerald-300'
  switch (kind) {
    case 'image': return <FileImage className={cls} aria-hidden="true" />
    case 'video': return <FileVideo className={cls} aria-hidden="true" />
    case 'audio': return <FileAudio className={cls} aria-hidden="true" />
    case 'csv':
    case 'xlsx':
      return <FileSpreadsheet className={cls} aria-hidden="true" />
    case 'json':
    case 'markdown':
    case 'text':
      return <FileCode2 className={cls} aria-hidden="true" />
    case 'pdf':
    case 'docx':
      return <FileType2 className={cls} aria-hidden="true" />
    default:
      return <File className={cls} aria-hidden="true" />
  }
}

/** Rendu markdown minimal et sûr (aucun HTML injecté). */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g
  let last = 0
  let index = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0
    if (start > last) parts.push(text.slice(last, start))
    const token = match[0]
    if (token.startsWith('**')) {
      parts.push(<strong key={`${keyPrefix}-b-${index}`}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('`')) {
      parts.push(
        <code key={`${keyPrefix}-c-${index}`} className="rounded bg-black/5 px-1 py-0.5 font-mono text-[0.85em] dark:bg-white/10">
          {token.slice(1, -1)}
        </code>,
      )
    } else {
      parts.push(<em key={`${keyPrefix}-i-${index}`}>{token.slice(1, -1)}</em>)
    }
    last = start + token.length
    index += 1
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

function MarkdownView({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let paragraph: string[] = []
  let list: string[] = []
  let key = 0

  const flushParagraph = () => {
    if (paragraph.length === 0) return
    const joined = paragraph.join(' ')
    blocks.push(
      <p key={`p-${key++}`} className="text-sm leading-6 text-[#26384F] dark:text-white/80">
        {renderInline(joined, `p-${key}`)}
      </p>,
    )
    paragraph = []
  }
  const flushList = () => {
    if (list.length === 0) return
    blocks.push(
      <ul key={`ul-${key++}`} className="list-disc space-y-1 pl-5 text-sm leading-6 text-[#26384F] dark:text-white/80">
        {list.map((item, index) => (
          <li key={`li-${key}-${index}`}>{renderInline(item, `li-${key}-${index}`)}</li>
        ))}
      </ul>,
    )
    list = []
  }

  for (const rawLine of lines) {
    const line = rawLine.trimEnd()
    if (line.trim() === '') {
      flushParagraph()
      flushList()
      continue
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    if (heading) {
      flushParagraph()
      flushList()
      const level = heading[1].length
      const content = heading[2]
      const cls =
        level === 1
          ? 'text-xl font-bold text-[#132B45] dark:text-white'
          : level === 2
            ? 'text-lg font-bold text-[#132B45] dark:text-white'
            : 'text-base font-semibold text-[#132B45] dark:text-white'
      blocks.push(
        <p key={`h-${key++}`} className={cls} role="heading" aria-level={level + 1}>
          {renderInline(content, `h-${key}`)}
        </p>,
      )
      continue
    }
    const item = /^[-*]\s+(.*)$/.exec(line)
    if (item) {
      flushParagraph()
      list.push(item[1])
      continue
    }
    if (/^---+$/.test(line)) {
      flushParagraph()
      flushList()
      blocks.push(<hr key={`hr-${key++}`} className="border-[#E5E7EB] dark:border-white/10" />)
      continue
    }
    flushList()
    paragraph.push(line.trim())
  }
  flushParagraph()
  flushList()
  return <div className="space-y-3">{blocks}</div>
}

export default function DocumentPreviewModal({
  open,
  onClose,
  fileName,
  mimeType,
  src,
  file,
  signed = false,
  toolbar,
  title,
}: DocumentPreviewModalProps) {
  const { t } = useTranslation()
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [blob, setBlob] = useState<Blob | null>(null)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [textPayload, setTextPayload] = useState<string | null>(null)
  const [docxReady, setDocxReady] = useState(false)
  const [docxError, setDocxError] = useState(false)
  const [xlsxSheets, setXlsxSheets] = useState<{ name: string; rows: string[][] }[] | null>(null)
  const [activeSheet, setActiveSheet] = useState(0)
  const [xlsxError, setXlsxError] = useState(false)
  const docxContainerRef = useRef<HTMLDivElement | null>(null)

  const displayName = useMemo(() => {
    if (fileName && fileName.trim()) return fileName.trim()
    if (file && 'name' in file && typeof file.name === 'string' && file.name) return file.name
    if (src) {
      const clean = src.split('?')[0].split('#')[0]
      const last = clean.split('/').filter(Boolean).pop()
      if (last) return decodeURIComponent(last)
    }
    return 'document'
  }, [fileName, file, src])

  const ext = extensionOf(displayName)
  const byteSize = file ? file.size : blob?.size ?? null
  const effectiveMime = (mimeType && mimeType !== 'application/octet-stream' ? mimeType : blob?.type) ||
    (ext === 'pdf' ? 'application/pdf' : '') ||
    ''
  const kind = kindFor(effectiveMime, ext)

  /* Reset d'état quand la source change (pattern « ajuster durant le rendu »). */
  const loadKey = `${open ? '1' : '0'}|${src ?? ''}|${file ? 'blob' : ''}|${mimeType ?? ''}`
  const [prevLoadKey, setPrevLoadKey] = useState(loadKey)
  if (prevLoadKey !== loadKey) {
    setPrevLoadKey(loadKey)
    setStatus('loading')
    setBlob(null)
    setTextPayload(null)
    setDocxReady(false)
    setDocxError(false)
    setXlsxSheets(null)
    setXlsxError(false)
    setActiveSheet(0)
  }

  /* Chargement du document (blob) à l'ouverture. */
  useEffect(() => {
    if (!open) return
    let cancelled = false
    let url: string | null = null

    const finish = (result: Blob | null, error = false) => {
      if (cancelled) return
      if (error || !result) {
        setStatus('error')
        return
      }
      setBlob(result)
      setStatus('ready')
    }

    if (file) {
      // Résolution asynchrone : React n'aime pas les setState synchrones dans l'effet.
      Promise.resolve()
        .then(() => {
          if (cancelled) return undefined
          const localUrl = URL.createObjectURL(file)
          url = localUrl
          setObjectUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev)
            return localUrl
          })
          finish(file as Blob)
          return undefined
        })
        .catch(() => finish(null, true))
      return () => {
        cancelled = true
        if (url) URL.revokeObjectURL(url)
      }
    }

    if (!src) {
      finish(null, true)
      return () => {
        cancelled = true
      }
    }

    // data-URI embarquée (ex: pièces de validation en base64) : décodage local.
    if (src.startsWith('data:')) {
      fetch(src)
        .then((res) => {
          if (!res.ok) throw new Error('data URI invalide')
          return res.blob()
        })
        .then((fetched) => {
          if (cancelled) return
          url = URL.createObjectURL(fetched)
          setObjectUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev)
            return url
          })
          finish(fetched)
        })
        .catch(() => finish(null, true))
      return () => {
        cancelled = true
        if (url) URL.revokeObjectURL(url)
      }
    }

    api
      .get(src, { responseType: 'blob', timeout: 45_000 })
      .then((res) => {
        const fetched: Blob = res.data
        url = URL.createObjectURL(fetched)
        if (cancelled) {
          URL.revokeObjectURL(url)
          return
        }
        setObjectUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev)
          return url
        })
        finish(fetched)
      })
      .catch(() => finish(null, true))

    return () => {
      cancelled = true
    }
  }, [open, src, file])

  /* Lecture texte pour CSV / JSON / Markdown / texte brut. */
  useEffect(() => {
    if (!open || status !== 'ready' || !blob) return
    if (kind !== 'csv' && kind !== 'json' && kind !== 'markdown' && kind !== 'text') return
    let cancelled = false
    blob
      .text()
      .then((text) => {
        if (!cancelled) setTextPayload(text)
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [open, status, blob, kind])

  /* Rendu Word (.docx) via docx-preview. */
  useEffect(() => {
    if (!open || status !== 'ready' || !blob || kind !== 'docx') return
    let cancelled = false
    const container = docxContainerRef.current
    if (!container) return
    container.innerHTML = ''
    import('docx-preview')
      .then(({ renderAsync }) =>
        renderAsync(blob, container, undefined, {
          inWrapper: true,
          ignoreLastRenderedPageBreak: true,
          breakPages: true,
          renderChanges: false,
        }),
      )
      .then(() => {
        if (!cancelled) setDocxReady(true)
      })
      .catch(() => {
        if (!cancelled) setDocxError(true)
      })
    return () => {
      cancelled = true
    }
  }, [open, status, blob, kind])

  /* Rendu Excel (.xlsx) via SheetJS. */
  useEffect(() => {
    if (!open || status !== 'ready' || !blob || kind !== 'xlsx') return
    let cancelled = false
    blob
      .arrayBuffer()
      .then((buffer) => import('xlsx').then((XLSX) => ({ XLSX, buffer })))
      .then(({ XLSX, buffer }) => {
        if (cancelled) return
        const workbook = XLSX.read(buffer, { type: 'array' })
        const sheets = workbook.SheetNames.slice(0, 12).map((name) => {
          const worksheet = workbook.Sheets[name]
          const grid = XLSX.utils.sheet_to_json<string[]>(worksheet, {
            header: 1,
            defval: '',
            blankrows: false,
            raw: false,
          })
          const rows = grid.slice(0, MAX_XLSX_ROWS).map((row) =>
            (Array.isArray(row) ? row : []).slice(0, MAX_CSV_COLS).map((cell) => String(cell ?? '')),
          )
          return { name, rows }
        })
        setXlsxSheets(sheets)
      })
      .catch(() => {
        if (!cancelled) setXlsxError(true)
      })
    return () => {
      cancelled = true
    }
  }, [open, status, blob, kind])

  /* Fermeture : Échap. */
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const downloadName = displayName
  const csvRows = useMemo(() => (kind === 'csv' && textPayload !== null ? parseCsv(textPayload) : null), [kind, textPayload])
  const csvTruncatedRows = (csvRows?.length ?? 0) > MAX_CSV_ROWS
  const csvTruncatedCols = (csvRows?.some((row) => row.length > MAX_CSV_COLS) ?? false)
  const jsonPretty = useMemo(() => {
    if (kind !== 'json' || textPayload === null) return null
    try {
      return JSON.stringify(JSON.parse(textPayload), null, 2)
    } catch {
      return textPayload
    }
  }, [kind, textPayload])

  if (!open) return null

  const body = (
    <div
      className="dashboard-theme fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-5"
      style={{ background: 'rgba(6, 16, 31, 0.62)' }}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? displayName}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-2xl dark:border-white/10 dark:bg-[#0F1E33]">
        {/* En-tête : nom, métadonnées, actions (édition si droits vérifiés) */}
        <div className="flex flex-wrap items-center gap-3 border-b border-[#E5E7EB] px-4 py-3 dark:border-white/10 sm:px-5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#E7F7F0] dark:bg-emerald-500/10">
            <KindIcon kind={kind} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[#132B45] dark:text-white" title={displayName}>
              {title ?? displayName}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#6B7280] dark:text-white/45">
              <span>{t('documents.preview.type')} : {effectiveMime || ext || '?'}</span>
              <span>{t('documents.preview.taille')} : {formatBytes(byteSize)}</span>
              <span className="inline-flex items-center gap-1 font-medium text-[#14735A] dark:text-emerald-300">
                {t('documents.preview.affiche')}
              </span>
              {signed ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#8A4B00] dark:text-amber-300">
                  <LockKeyhole className="h-3 w-3" aria-hidden="true" />
                  {t('documents.preview.signe')}
                </span>
              ) : null}
            </p>
          </div>

          {/* Commandes d'édition (droits vérifiés) + actions de lecture */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {toolbar ? <div className="flex items-center gap-2">{toolbar}</div> : null}
            {objectUrl ? (
              <a
                href={objectUrl}
                download={downloadName}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 text-xs font-semibold text-[#374151] transition hover:bg-[#F3F4F6] dark:border-white/10 dark:text-white/80 dark:hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('documents.preview.telecharger')}
              </a>
            ) : null}
            {objectUrl ? (
              <a
                href={objectUrl}
                target="_blank"
                rel="noreferrer"
                className="hidden min-h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 text-xs font-semibold text-[#374151] transition hover:bg-[#F3F4F6] dark:border-white/10 dark:text-white/80 dark:hover:bg-white/10 sm:inline-flex"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                {t('documents.preview.ouvrirOnglet')}
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="grid h-9 w-9 place-items-center rounded-lg text-[#6B7280] transition hover:bg-[#F3F4F6] hover:text-[#111827] dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white"
              aria-label={t('documents.preview.fermer')}
              title={t('documents.preview.fermer')}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Corps : rendu temps réel selon le type */}
        <div className="min-h-0 flex-1 overflow-auto bg-[#F6F5F1] dark:bg-[#0A1626]">
          {status === 'loading' ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-[#6B7280] dark:text-white/50">
              <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
              <p className="text-sm">{t('documents.preview.chargement')}</p>
            </div>
          ) : status === 'error' ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <AlertTriangle className="h-8 w-8 text-amber-600" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#132B45] dark:text-white">{t('documents.preview.erreur')}</p>
              <p className="max-w-md text-xs leading-5 text-[#6B7280] dark:text-white/50">{t('documents.preview.erreurDetail')}</p>
              {objectUrl ? (
                <a
                  href={objectUrl}
                  download={downloadName}
                  className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#0F2C52] px-4 text-xs font-semibold text-white hover:bg-[#16395F]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {t('documents.preview.telecharger')}
                </a>
              ) : null}
            </div>
          ) : kind === 'pdf' && objectUrl ? (
            <object data={objectUrl} type="application/pdf" className="h-full w-full" aria-label={displayName}>
              <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
                <FileText className="h-8 w-8 text-[#8A97A8]" aria-hidden="true" />
                <a href={objectUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2C52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16395F]">
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  {t('documents.preview.ouvrirOnglet')}
                </a>
              </div>
            </object>
          ) : kind === 'image' && objectUrl ? (
            <div className="flex h-full items-center justify-center p-4">
              <img src={objectUrl} alt={displayName} className="max-h-full max-w-full object-contain" />
            </div>
          ) : kind === 'video' && objectUrl ? (
            <div className="flex h-full items-center justify-center p-4">
              <video src={objectUrl} controls className="max-h-full max-w-full" preload="metadata" />
            </div>
          ) : kind === 'audio' && objectUrl ? (
            <div className="flex h-full items-center justify-center p-8">
              <audio src={objectUrl} controls className="w-full max-w-xl" />
            </div>
          ) : kind === 'csv' && csvRows ? (
            <div className="p-4">
              {csvTruncatedRows || csvTruncatedCols ? (
                <p className="mb-2 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  {csvTruncatedRows ? t('documents.preview.csvLignesTronquees', { count: MAX_CSV_ROWS }) : null}
                  {csvTruncatedRows && csvTruncatedCols ? ' · ' : null}
                  {csvTruncatedCols ? t('documents.preview.csvColonnesTronquees', { count: MAX_CSV_COLS }) : null}
                </p>
              ) : null}
              <div className="overflow-auto rounded-lg border border-[#E5E7EB] bg-white dark:border-white/10 dark:bg-[#0F1E33]">
                <table className="min-w-full text-left text-xs">
                  <tbody>
                    {csvRows.slice(0, MAX_CSV_ROWS).map((row, rowIndex) => (
                      <tr key={rowIndex} className={rowIndex % 2 === 0 ? 'bg-[#FCFCFA] dark:bg-white/[0.03]' : ''}>
                        {row.slice(0, MAX_CSV_COLS).map((cell, cellIndex) =>
                          rowIndex === 0 ? (
                            <th key={cellIndex} className="border-b border-[#E5E7EB] px-3 py-2 font-semibold text-[#26384F] dark:border-white/10 dark:text-white/85">
                              {cell}
                            </th>
                          ) : (
                            <td key={cellIndex} className="border-b border-[#F0EFEB] px-3 py-1.5 text-[#374151] dark:border-white/5 dark:text-white/70">
                              {cell}
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : kind === 'json' && jsonPretty !== null ? (
            <pre className="h-full overflow-auto whitespace-pre-wrap p-5 font-mono text-xs leading-6 text-[#26384F] dark:text-emerald-100/90">{jsonPretty}</pre>
          ) : kind === 'markdown' && textPayload !== null ? (
            <div className="mx-auto max-w-3xl p-5">
              <MarkdownView text={textPayload} />
            </div>
          ) : kind === 'text' && textPayload !== null ? (
            <pre className="h-full overflow-auto whitespace-pre-wrap p-5 font-mono text-xs leading-6 text-[#26384F] dark:text-white/80">{textPayload}</pre>
          ) : kind === 'docx' ? (
            <div className="p-4">
              {docxError ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
                  <AlertTriangle className="h-8 w-8 text-amber-600" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[#132B45] dark:text-white">{t('documents.preview.erreur')}</p>
                  <p className="max-w-md text-xs leading-5 text-[#6B7280] dark:text-white/50">{t('documents.preview.erreurDetail')}</p>
                </div>
              ) : (
                <>
                  {!docxReady ? (
                    <div className="flex items-center justify-center gap-3 py-10 text-[#6B7280] dark:text-white/50">
                      <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                      <p className="text-sm">{t('documents.preview.chargement')}</p>
                    </div>
                  ) : null}
                  <div ref={docxContainerRef} className="mx-auto w-full max-w-4xl overflow-hidden rounded-lg bg-white shadow-sm" />
                </>
              )}
            </div>
          ) : kind === 'xlsx' ? (
            <div className="p-4">
              {xlsxError ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
                  <AlertTriangle className="h-8 w-8 text-amber-600" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[#132B45] dark:text-white">{t('documents.preview.erreur')}</p>
                  <p className="max-w-md text-xs leading-5 text-[#6B7280] dark:text-white/50">{t('documents.preview.erreurDetail')}</p>
                </div>
              ) : !xlsxSheets ? (
                <div className="flex items-center justify-center gap-3 py-10 text-[#6B7280] dark:text-white/50">
                  <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                  <p className="text-sm">{t('documents.preview.chargement')}</p>
                </div>
              ) : (
                <>
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    {xlsxSheets.map((sheet, index) => (
                      <button
                        key={sheet.name}
                        type="button"
                        onClick={() => setActiveSheet(index)}
                        className={`min-h-8 rounded-md border px-3 text-[11px] font-semibold transition ${
                          index === activeSheet
                            ? 'border-[#14735A] bg-[#14735A] text-white'
                            : 'border-[#E5E7EB] bg-white text-[#374151] hover:border-[#14735A] dark:border-white/10 dark:bg-white/5 dark:text-white/75'
                        }`}
                      >
                        {t('documents.preview.xlsxFeuille')} : {sheet.name}
                      </button>
                    ))}
                  </div>
                  {xlsxSheets[activeSheet] && xlsxSheets[activeSheet].rows.length > MAX_XLSX_ROWS ? (
                    <p className="mb-2 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      {t('documents.preview.xlsxLignesTronquees', { count: MAX_XLSX_ROWS })}
                    </p>
                  ) : null}
                  <div className="overflow-auto rounded-lg border border-[#E5E7EB] bg-white dark:border-white/10 dark:bg-[#0F1E33]">
                    <table className="min-w-full text-left text-xs">
                      <tbody>
                        {(xlsxSheets[activeSheet]?.rows ?? []).map((row, rowIndex) => (
                          <tr key={rowIndex} className={rowIndex % 2 === 0 ? 'bg-[#FCFCFA] dark:bg-white/[0.03]' : ''}>
                            {row.map((cell, cellIndex) =>
                              rowIndex === 0 ? (
                                <th key={cellIndex} className="border-b border-[#E5E7EB] px-3 py-2 font-semibold text-[#26384F] dark:border-white/10 dark:text-white/85">
                                  {cell}
                                </th>
                              ) : (
                                <td key={cellIndex} className="border-b border-[#F0EFEB] px-3 py-1.5 text-[#374151] dark:border-white/5 dark:text-white/70">
                                  {cell}
                                </td>
                              ),
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <FileArchive className="h-8 w-8 text-[#8A97A8]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#132B45] dark:text-white">{t('documents.preview.typeInconnu')}</p>
              <p className="max-w-md text-xs leading-5 text-[#6B7280] dark:text-white/50">{t('documents.preview.typeInconnuDetail')}</p>
              {objectUrl ? (
                <a href={objectUrl} download={downloadName} className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#0F2C52] px-4 text-xs font-semibold text-white hover:bg-[#16395F]">
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {t('documents.preview.telecharger')}
                </a>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  )

  return createPortal(body, document.body)
}
