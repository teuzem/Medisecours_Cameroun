'use client'

/**
 * Visionneuse de document de la messagerie, fidèle à WhatsApp Web :
 * expéditeur et date en en-tête, actions complètes (recherche, détails,
 * important, épingler, réagir, transférer, télécharger), navigation entre
 * documents de la discussion, aperçu universel (PDF en canvas, feuilles,
 * Word, présentations, archives, texte) et annotations (dessin,
 * surlignage, soulignement, barré) enregistrées dans le document.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, ExternalLink, FileArchive, FileText,
  Highlighter, Info, Loader2, PenLine, Pencil, Pin, Save, Search, Smile, Star, Strikethrough, Trash2,
  Underline, Undo2, X, ZoomIn, ZoomOut,
} from 'lucide-react'
import api from '@/api/axios'
import type { ChatMessage } from '@/hooks/useMessaging'
import UserAvatar from './UserAvatar'
import { list7zEntries, listRarEntries, parseCsv } from './documentPreview'
import styles from './DocumentViewer.module.css'

export type ViewerDoc = {
  url: string
  name: string
  mimeType?: string
  size?: number
  message: ChatMessage | null
}

type Props = {
  doc: ViewerDoc | null
  senderLabel: string
  senderPhoto?: string | null
  dateLabel: string
  documents: ChatMessage[]
  onClose: () => void
  onNavigate: (message: ChatMessage) => void
  onForward: (message: ChatMessage) => void
  onReact: (message: ChatMessage, emoji: string) => void
  onPinToggle: (message: ChatMessage) => void
  pinned: boolean
  important: boolean
  onToggleImportant: (message: ChatMessage) => void
  onSaveDocument?: (message: ChatMessage, file: File) => Promise<void>
  notify?: (message: string, kind?: 'success' | 'error') => void
}

const DOC_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏']
const ANNOTATION_COLORS = ['#d92d20', '#111b21', '#1e8e5a', '#2f6fd0', '#eab308', '#7c5ce7']
const ACROBAT_URL = 'https://www.adobe.com/acrobat/online/pdf-editor.html'

type DocKind = 'pdf' | 'image' | 'video' | 'audio' | 'text' | 'csv' | 'sheet' | 'docx' | 'slides' | 'odt' | 'zip' | 'archive' | 'other'
type StrokeMode = 'draw' | 'highlight' | 'underline' | 'strike'
type Pt = { x: number; y: number }
type Stroke = { id: number; mode: StrokeMode; color: string; width: number; points: Pt[] }

/** Ligne de texte détectée pour l’accrochage soulignement/barré (coordonnées du calque). */
type SnapLine = { left: number; right: number; top: number; bottom: number; baseline: number; mid: number }

function kindOf(name: string, mime?: string): DocKind {
  const ext = (name.split('.').pop() || '').toLowerCase()
  const m = (mime ?? '').toLowerCase()
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'tif', 'tiff'].includes(ext)) return 'image'
  if (m.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v', 'mkv'].includes(ext)) return 'video'
  if (m.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(ext)) return 'audio'
  if (m.includes('csv') || ext === 'csv') return 'csv'
  if (ext === 'docx' || m.includes('wordprocessingml')) return 'docx'
  if (ext === 'xlsx' || ext === 'xls' || m.includes('spreadsheetml') || m.includes('ms-excel')) return 'sheet'
  if (ext === 'pptx' || ext === 'ppt' || ext === 'odp' || m.includes('presentationml') || m.includes('ms-powerpoint')) return 'slides'
  if (ext === 'odt' || ext === 'ods' || m.startsWith('application/vnd.oasis.opendocument')) return 'odt'
  if (ext === 'zip' || m === 'application/zip' || m === 'application/x-zip-compressed') return 'zip'
  if (['rar', '7z', 'tar', 'gz', 'bz2'].includes(ext)) return 'archive'
  if (m.startsWith('text/') || ['txt', 'md', 'rtf', 'json', 'log', 'xml'].includes(ext)) return 'text'
  if (ext === 'doc') return 'other'
  return 'other'
}

const EDITABLE_KINDS: DocKind[] = ['pdf', 'image', 'csv', 'sheet', 'docx', 'slides', 'odt', 'text']

function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`
}

function stripRtf(text: string): string {
  return text
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, ' ')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, '&')
}

function stripTags(xml: string): string {
  return decodeEntities(xml.replace(/<[^>]+>/g, ''))
}

function baseName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

function drawStrokePath(ctx: CanvasRenderingContext2D, stroke: Stroke, map: (p: Pt) => Pt) {
  if (stroke.points.length === 0) return
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (stroke.mode === 'highlight') {
    ctx.globalAlpha = 0.42
    ctx.strokeStyle = stroke.color
    ctx.lineWidth = Math.max(10, stroke.width * 4)
  } else if (stroke.mode === 'underline' || stroke.mode === 'strike') {
    ctx.strokeStyle = stroke.color
    ctx.lineWidth = Math.max(2, stroke.width)
  } else {
    ctx.strokeStyle = stroke.color
    ctx.lineWidth = Math.max(1, stroke.width)
  }
  ctx.beginPath()
  stroke.points.forEach((p, i) => {
    const q = map(p)
    if (i === 0) ctx.moveTo(q.x, q.y)
    else ctx.lineTo(q.x, q.y)
  })
  if (stroke.points.length === 1) {
    const q = map(stroke.points[0])
    ctx.lineTo(q.x + 0.01, q.y + 0.01)
  }
  ctx.stroke()
  ctx.restore()
}

function hexToRgbTuple(hex: string): [number, number, number] {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const v = Number.parseInt(h || '000000', 16)
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]
}

/** Découpe un segment à un rectangle (Liang-Barsky) ; null s’il est entièrement dehors. */
function clipSegmentToRect(
  x1: number, y1: number, x2: number, y2: number,
  maxX: number, maxY: number,
): [number, number, number, number] | null {
  let t0 = 0
  let t1 = 1
  const dx = x2 - x1
  const dy = y2 - y1
  const edges: Array<[number, number]> = [[-dx, x1], [dx, maxX - x1], [-dy, y1], [dy, maxY - y1]]
  for (const [p, q] of edges) {
    if (p === 0) { if (q < 0) return null; continue }
    const t = q / p
    if (p < 0) { if (t > t1) return null; t0 = Math.max(t0, t) }
    else { if (t < t0) return null; t1 = Math.min(t1, t) }
  }
  return [x1 + dx * t0, y1 + dy * t0, x1 + dx * t1, y1 + dy * t1]
}

function WhatsAppForwardIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 19.8v-2.6A6.4 6.4 0 0 1 10.9 10.8h4.9" />
      <path d="M12.6 6.6 16.3 10.8l-3.7 4.2" />
      <path d="M13.4 8.9l2.2 2.1-2.2 2.2" />
    </svg>
  )
}

export default function DocumentViewer({ doc, senderLabel, senderPhoto, dateLabel, documents, onClose, onNavigate, onForward, onReact, onPinToggle, pinned, important, onToggleImportant, onSaveDocument, notify }: Props) {
  const { t } = useTranslation()
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [blobObj, setBlobObj] = useState<Blob | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [engineFailed, setEngineFailed] = useState(false)
  const [textContent, setTextContent] = useState<string | null>(null)
  const [renderedText, setRenderedText] = useState('')
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState<number | null>(null)
  const [zoom, setZoom] = useState(100)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reactOpen, setReactOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [matchIndex, setMatchIndex] = useState(0)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [sheetNames, setSheetNames] = useState<string[]>([])
  const [activeSheet, setActiveSheet] = useState('')
  const [zipEntries, setZipEntries] = useState<Array<{ name: string; size: number }>>([])
  const [zipTotal, setZipTotal] = useState(0)
  const [archiveEntries, setArchiveEntries] = useState<Array<{ name: string; size: number }>>([])
  const [archiveTotal, setArchiveTotal] = useState(0)
  const [archiveFailed, setArchiveFailed] = useState(false)
  const [slides, setSlides] = useState<Array<{ title: string; lines: string[] }>>([])
  const [odtParas, setOdtParas] = useState<string[]>([])
  const [odtRows, setOdtRows] = useState<string[][]>([])
  const [pdfTextByPage, setPdfTextByPage] = useState<string[]>([])
  const [editing, setEditing] = useState(false)
  const [editMode, setEditMode] = useState<StrokeMode>('draw')
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [strokeColor, setStrokeColor] = useState('#d92d20')
  const [strokeWidth, setStrokeWidth] = useState(3)
  const [saving, setSaving] = useState(false)
  const [savedBanner, setSavedBanner] = useState(false)
  const [convertedToPdf, setConvertedToPdf] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [reloadNonce, setReloadNonce] = useState(0)
  const [override, setOverride] = useState<{ forId: number | null; name: string; mimeType?: string; size?: number } | null>(null)

  const findInputRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const pdfContainerRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const genericRef = useRef<HTMLDivElement>(null)
  const pdfDocRef = useRef<any>(null)
  const pdfPageSizesRef = useRef<Array<{ w: number; h: number }>>([])
  const workbookRef = useRef<any>(null)
  const strokesRef = useRef<Stroke[]>([])
  const currentStrokeIdRef = useRef<number | null>(null)
  const strokeSeqRef = useRef(0)
  const dragStartRef = useRef<Pt | null>(null)
  const dragGroupRef = useRef<number[]>([])
  const pdfTextItemsRef = useRef<Array<Array<{ str: string; transform: number[]; width: number; height: number }>>>([])
  const lastDocIdRef = useRef<number | null>(null)

  useEffect(() => { strokesRef.current = strokes }, [strokes])

  const effectiveName = override && doc && override.forId === doc.message?.id ? override.name : doc?.name ?? ''
  const effectiveMime = override && doc && override.forId === doc.message?.id ? override.mimeType : doc?.mimeType
  const effectiveSize = override && doc && override.forId === doc.message?.id ? override.size : doc?.size
  const kind: DocKind = useMemo(() => (doc ? kindOf(effectiveName || doc.name, effectiveMime) : 'other'), [doc, effectiveName, effectiveMime])
  const editable = EDITABLE_KINDS.includes(kind)
  const docIndex = doc?.message ? documents.findIndex((m) => m.id === doc.message?.id) : -1
  const hasPrevDoc = docIndex > 0
  const hasNextDoc = docIndex >= 0 && docIndex < documents.length - 1
  const message = doc?.message ?? null

  /* Chargement du fichier (blob) */
  useEffect(() => {
    if (!doc) return undefined
    let cancelled = false
    let createdUrl: string | null = null
    void Promise.resolve().then(() => {
      if (cancelled) return undefined
      setLoading(true)
      setFailed(false)
      setEngineFailed(false)
      setBlobObj(null)
      setTextContent(null)
      setRenderedText('')
      setPage(1)
      setZoom(100)
      setPageCount(null)
      setMenuOpen(false)
      setReactOpen(false)
      setFindOpen(false)
      setFindQuery('')
      setMatchIndex(0)
      setDetailsOpen(false)
      setSheetNames([])
      setActiveSheet('')
      setZipEntries([])
      setZipTotal(0)
      setArchiveEntries([])
      setArchiveTotal(0)
      setArchiveFailed(false)
      pdfTextItemsRef.current = []
      setSlides([])
      setOdtParas([])
      setOdtRows([])
      setPdfTextByPage([])
      setEditing(false)
      setStrokes([])
      if (reloadNonce === 0 || lastDocIdRef.current !== (doc.message?.id ?? null)) {
        setSavedBanner(false)
        setConvertedToPdf(false)
      }
      lastDocIdRef.current = doc.message?.id ?? null
      setSaveError('')
      pdfDocRef.current = null
      pdfPageSizesRef.current = []
      workbookRef.current = null
      const url = reloadNonce > 0 ? `${doc.url}${doc.url.includes('?') ? '&' : '?'}v=${reloadNonce}-${Date.now()}` : doc.url
      return api.get(url, { responseType: 'blob', timeout: 60000 })
    }).then(async (res) => {
      if (!res) return
      if (cancelled) return
      const blob: Blob = res.data
      createdUrl = URL.createObjectURL(blob)
      setObjectUrl(createdUrl)
      setBlobObj(blob)
      setLoading(false)
      if (kind === 'text' || kind === 'csv') {
        try {
          let text = await blob.text()
          if ((effectiveName.split('.').pop() || '').toLowerCase() === 'rtf') text = stripRtf(text)
          if (!cancelled) setTextContent(text)
        } catch { /* affichage via l’objet sinon */ }
      }
    }).catch(() => { if (!cancelled) { setLoading(false); setFailed(true) } })
    return () => { cancelled = true; if (createdUrl) URL.revokeObjectURL(createdUrl) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.url, doc?.message?.id, reloadNonce])

  /* PDF : rendu canvas de toutes les pages */
  useEffect(() => {
    if (!blobObj || kind !== 'pdf') return undefined
    let cancelled = false
    let renderTask: any = null
    void (async () => {
      const container = pdfContainerRef.current
      if (!container) return
      container.innerHTML = ''
      setEngineFailed(false)
      try {
        const pdfjs: any = await import('pdfjs-dist')
        try { pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs' } catch { /* repli */ }
        const data = new Uint8Array(await blobObj.arrayBuffer())
        const pdf = await pdfjs.getDocument({ data }).promise
        if (cancelled) { await pdf.destroy?.(); return }
        pdfDocRef.current = pdf
        setPageCount(pdf.numPages)
        const texts: string[] = []
        const sizes: Array<{ w: number; h: number }> = []
        const itemsByPage: Array<Array<{ str: string; transform: number[]; width: number; height: number }>> = []
        for (let p = 1; p <= pdf.numPages; p++) {
          const pg = await pdf.getPage(p)
          const base = pg.getViewport({ scale: 1 })
          sizes.push({ w: base.width, h: base.height })
          try {
            const tc = await pg.getTextContent()
            texts.push(tc.items.map((it: any) => ('str' in it ? it.str : '')).join(' '))
            itemsByPage.push(tc.items.filter((it: any) => 'str' in it).map((it: any) => ({
              str: String(it.str ?? ''), transform: it.transform, width: it.width ?? 0, height: it.height ?? 0,
            })))
          } catch { texts.push(''); itemsByPage.push([]) }
        }
        pdfTextItemsRef.current = itemsByPage
        if (cancelled) return
        pdfPageSizesRef.current = sizes
        setPdfTextByPage(texts)
        setRenderedText(texts.join('\n'))
        for (let p = 1; p <= pdf.numPages; p++) {
          if (cancelled) return
          const pg = await pdf.getPage(p)
          const base = pg.getViewport({ scale: 1 })
          const targetWidth = 880 * (zoom / 100)
          const scale = Math.max(0.2, targetWidth / Math.max(1, base.width))
          const viewport = pg.getViewport({ scale })
          const wrap = document.createElement('div')
          wrap.className = styles.pdfPageWrap ?? ''
          wrap.setAttribute('data-page', String(p))
          const canvas = document.createElement('canvas')
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          canvas.style.width = `${Math.floor(viewport.width)}px`
          canvas.style.height = 'auto'
          canvas.style.display = 'block'
          wrap.appendChild(canvas)
          container.appendChild(wrap)
          const ctx = canvas.getContext('2d')
          if (!ctx) continue
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          renderTask = pg.render({ canvasContext: ctx, canvas, viewport })
          await renderTask.promise
        }
      } catch {
        if (!cancelled) setEngineFailed(true)
      }
    })()
    return () => {
      cancelled = true
      try { renderTask?.cancel?.() } catch { /* déjà terminée */ }
    }
  }, [blobObj, kind, zoom])

  /* Feuille de calcul : onglets + tableau HTML de la feuille active */
  const renderActiveSheet = useCallback((wb: any, sheetName: string, container: HTMLElement | null) => {
    if (!wb || !container || !sheetName) return
    const ws = wb.Sheets[sheetName]
    if (!ws) return
    container.innerHTML = ''
    const holder = document.createElement('div')
    holder.innerHTML = ''
    // sheet_to_html produit le tableau complet de la feuille
    void import('xlsx').then((xlsxMod: any) => {
      const html: string = xlsxMod.utils.sheet_to_html(ws)
      holder.innerHTML = html
      container.appendChild(holder)
      setRenderedText(holder.textContent ?? '')
    }).catch(() => setEngineFailed(true))
  }, [])

  useEffect(() => {
    if (!blobObj || kind !== 'sheet') return undefined
    let cancelled = false
    void (async () => {
      try {
        const XLSX: any = await import('xlsx')
        const wb = XLSX.read(await blobObj.arrayBuffer(), { type: 'array' })
        if (cancelled) return
        workbookRef.current = wb
        const names: string[] = wb.SheetNames ?? []
        setSheetNames(names)
        const first = names[0] ?? ''
        setActiveSheet(first)
        renderActiveSheet(wb, first, genericRef.current)
      } catch {
        if (!cancelled) setEngineFailed(true)
      }
    })()
    return () => { cancelled = true }
  }, [blobObj, kind, renderActiveSheet])

  useEffect(() => {
    if (kind !== 'sheet' || !activeSheet || !workbookRef.current) return
    renderActiveSheet(workbookRef.current, activeSheet, genericRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSheet, kind])

  /* DOCX */
  useEffect(() => {
    if (!blobObj || kind !== 'docx') return undefined
    let cancelled = false
    void (async () => {
      const container = genericRef.current
      if (!container) return
      container.innerHTML = ''
      try {
        const { renderAsync } = await import('docx-preview')
        const buf = await blobObj.arrayBuffer()
        await renderAsync(buf, container, undefined, { inWrapper: true, ignoreHeight: true })
        if (cancelled) return
        setRenderedText(container.textContent ?? '')
        if (container.childElementCount === 0) setEngineFailed(true)
      } catch {
        if (!cancelled) setEngineFailed(true)
      }
    })()
    return () => { cancelled = true }
  }, [blobObj, kind])

  /* Présentation : textes des diapositives */
  useEffect(() => {
    if (!blobObj || kind !== 'slides') return undefined
    let cancelled = false
    void (async () => {
      try {
        const JSZip = (await import('jszip')).default
        const zip = await JSZip.loadAsync(blobObj)
        const paths = Object.keys(zip.files)
          .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
          .sort((a, b) => {
            const na = parseInt(a.match(/slide(\d+)/)?.[1] ?? '0', 10)
            const nb = parseInt(b.match(/slide(\d+)/)?.[1] ?? '0', 10)
            return na - nb
          })
        const out: Array<{ title: string; lines: string[] }> = []
        for (const [index, path] of paths.slice(0, 30).entries()) {
          const xml = await zip.file(path)?.async('string')
          if (!xml) continue
          const texts = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decodeEntities(m[1])).filter((t) => t.trim() !== '')
          out.push({ title: `Diapositive ${index + 1}`, lines: texts })
        }
        if (cancelled) return
        if (out.length === 0) { setEngineFailed(true); return }
        setSlides(out)
        setRenderedText(out.map((s) => [s.title, ...s.lines].join('\n')).join('\n'))
      } catch {
        if (!cancelled) setEngineFailed(true)
      }
    })()
    return () => { cancelled = true }
  }, [blobObj, kind])

  /* ODF (texte, tableur, présentation) : extraction depuis content.xml */
  useEffect(() => {
    if (!blobObj || kind !== 'odt') return undefined
    let cancelled = false
    void (async () => {
      try {
        const JSZip = (await import('jszip')).default
        const zip = await JSZip.loadAsync(blobObj)
        const entry = zip.file('content.xml')
        if (!entry) { if (!cancelled) setEngineFailed(true); return }
        const xml = await entry.async('string')
        if (cancelled) return
        const isSpreadsheet = (effectiveName.split('.').pop() || '').toLowerCase() === 'ods'
        if (isSpreadsheet) {
          const rowMatches = [...xml.matchAll(/<table:table-row[^>]*>([\s\S]*?)<\/table:table-row>/g)]
          const rows: string[][] = rowMatches.map((rm) => {
            const cells = [...rm[1].matchAll(/<table:table-cell[^>]*>([\s\S]*?)<\/table:table-cell>/g)]
            return cells.map((cm) => stripTags(cm[1]).trim())
          }).filter((r) => r.some((c) => c !== ''))
          if (rows.length > 0) {
            setOdtRows(rows.slice(0, 200))
            setRenderedText(rows.map((r) => r.join(' ')).join('\n'))
            return
          }
        }
        const chunks = xml.split(/<\/(?:text:p|text:h)>/)
        const paras: string[] = []
        for (const chunk of chunks) {
          const text = stripTags(chunk).trim()
          if (!text) continue
          paras.push(text)
          if (paras.length >= 200) break
        }
        if (paras.length === 0) { setEngineFailed(true); return }
        setOdtParas(paras)
        setRenderedText(paras.join('\n'))
      } catch {
        if (!cancelled) setEngineFailed(true)
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobObj, kind])

  /* Archive ZIP : listing */
  useEffect(() => {
    if (!blobObj || kind !== 'zip') return undefined
    let cancelled = false
    void (async () => {
      try {
        const JSZip = (await import('jszip')).default
        const zip = await JSZip.loadAsync(blobObj)
        if (cancelled) return
        const entries = Object.values(zip.files).filter((f: any) => !f.dir)
        setZipTotal(entries.length)
        setZipEntries(entries.slice(0, 100).map((entry: any) => ({
          name: entry.name as string,
          size: (entry._data?.uncompressedSize as number | undefined) ?? 0,
        })))
        setRenderedText(entries.map((e: any) => e.name as string).join('\n'))
        if (entries.length === 0) setEngineFailed(true)
      } catch {
        if (!cancelled) setEngineFailed(true)
      }
    })()
    return () => { cancelled = true }
  }, [blobObj, kind])

  /* Archive RAR/7z : listing seul ; tout échec retombe sur la carte générique */
  useEffect(() => {
    if (!blobObj || kind !== 'archive') return undefined
    const ext = (effectiveName.split('.').pop() || '').toLowerCase()
    if (ext !== 'rar' && ext !== '7z') return undefined
    let cancelled = false
    void (async () => {
      try {
        const entries = ext === 'rar' ? await listRarEntries(blobObj) : await list7zEntries(blobObj)
        if (cancelled) return
        setArchiveTotal(entries.length)
        setArchiveEntries(entries.slice(0, 100))
        setRenderedText(entries.map((e) => e.name).join('\n'))
        if (entries.length === 0) setArchiveFailed(true)
      } catch {
        if (!cancelled) setArchiveFailed(true)
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobObj, kind])

  /* Calque d’annotation : taille et redessin */
  const drawOverlay = useCallback(() => {
    const canvas = overlayRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (const stroke of strokesRef.current) {
      drawStrokePath(ctx, stroke, (p) => p)
    }
  }, [])

  const syncOverlaySize = useCallback(() => {
    const canvas = overlayRef.current
    const content = contentRef.current
    if (!canvas || !content) return
    const w = Math.max(1, content.offsetWidth)
    const h = Math.max(1, content.offsetHeight)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    drawOverlay()
  }, [drawOverlay])

  useEffect(() => { syncOverlaySize() }, [strokes, editing, syncOverlaySize])
  useEffect(() => {
    if (!contentRef.current) return undefined
    const el = contentRef.current
    const ro = new ResizeObserver(() => syncOverlaySize())
    ro.observe(el)
    return () => ro.disconnect()
  }, [syncOverlaySize, kind, blobObj])

  /* Clavier */
  useEffect(() => {
    if (!doc) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editing) { setEditing(false); setStrokes([]) }
        else if (menuOpen) setMenuOpen(false)
        else if (reactOpen) setReactOpen(false)
        else if (detailsOpen) setDetailsOpen(false)
        else if (findOpen) setFindOpen(false)
        else onClose()
        return
      }
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      if (e.key === 'ArrowLeft' && hasPrevDoc && docIndex >= 0) onNavigate(documents[docIndex - 1])
      if (e.key === 'ArrowRight' && hasNextDoc && docIndex >= 0) onNavigate(documents[docIndex + 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [doc, docIndex, documents, hasNextDoc, hasPrevDoc, onClose, onNavigate, editing, menuOpen, reactOpen, detailsOpen, findOpen])

  useEffect(() => { if (findOpen) findInputRef.current?.focus() }, [findOpen])

  /* Recherche */
  const csvRows = useMemo(() => (kind === 'csv' && textContent ? parseCsv(textContent) : []), [kind, textContent])

  const findSource = useMemo(() => {
    if (kind === 'pdf') return pdfTextByPage.join('\n')
    if (kind === 'text' || kind === 'csv') return textContent ?? ''
    return renderedText
  }, [kind, pdfTextByPage, textContent, renderedText])

  const findMatches = useMemo(() => {
    const needle = findQuery.trim().toLowerCase()
    if (!needle || !findSource) return 0
    return findSource.toLowerCase().split(needle).length - 1
  }, [findQuery, findSource])

  const pdfMatchPages = useMemo(() => {
    const needle = findQuery.trim().toLowerCase()
    if (!needle || kind !== 'pdf') return []
    const pages: number[] = []
    pdfTextByPage.forEach((txt, i) => { if (txt.toLowerCase().includes(needle)) pages.push(i + 1) })
    return pages
  }, [findQuery, kind, pdfTextByPage])

  const scrollToPdfPage = useCallback((pageNumber: number) => {
    setPage(pageNumber)
    const container = pdfContainerRef.current
    const wrap = container?.querySelector(`[data-page="${pageNumber}"]`) as HTMLElement | null
    wrap?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  useEffect(() => {
    // Saut à la première page contenant le terme recherché.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (kind === 'pdf' && pdfMatchPages.length > 0) scrollToPdfPage(pdfMatchPages[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [findQuery])

  const highlightedParts = useCallback((text: string) => {
    const rawNeedle = findQuery.trim()
    if (!rawNeedle) return text
    const needle = rawNeedle.toLowerCase()
    const parts: Array<{ text: string; hit: boolean }> = []
    let rest = text
    for (;;) {
      const idx = rest.toLowerCase().indexOf(needle)
      if (idx < 0) { if (rest) parts.push({ text: rest, hit: false }); break }
      if (idx > 0) parts.push({ text: rest.slice(0, idx), hit: false })
      parts.push({ text: rest.slice(idx, idx + rawNeedle.length), hit: true })
      rest = rest.slice(idx + rawNeedle.length)
    }
    return parts
  }, [findQuery])

  const highlightedText = useMemo(() => {
    if (!textContent) return null
    if (!findQuery.trim()) return textContent
    return highlightedParts(textContent)
  }, [textContent, findQuery, highlightedParts])

  /* Dessin sur le calque */
  const overlayPoint = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  /**
   * Lignes de texte du contenu rendu, en coordonnées du calque.
   * PDF : baselines calculées depuis les items pdf.js (transform) mappées
   * sur les canevas de pages. Autres aperçus : rects des nœuds de texte DOM.
   */
  const getSnapLines = useCallback((): SnapLine[] => {
    const originEl = overlayRef.current ?? contentRef.current
    if (!originEl) return []
    const origin = originEl.getBoundingClientRect()
    if (kind === 'pdf') {
      const container = pdfContainerRef.current
      if (!container) return []
      const lines: SnapLine[] = []
      const wraps = container.querySelectorAll<HTMLElement>('[data-page]')
      wraps.forEach((wrap, idx) => {
        const canvas = wrap.querySelector('canvas') as HTMLCanvasElement | null
        const items = pdfTextItemsRef.current[idx]
        const size = pdfPageSizesRef.current[idx]
        if (!canvas || !items || !size || canvas.width === 0) return
        const wr = wrap.getBoundingClientRect()
        const dx = wr.left - origin.left
        const dy = wr.top - origin.top
        const sx = wr.width / canvas.width
        const sy = wr.height / canvas.height
        const scale = canvas.width / Math.max(1, size.w)
        for (const item of items) {
          if (!item.str.trim()) continue
          const t = item.transform
          const vx = t[4] * scale
          const baselineY = (size.h - t[5]) * scale
          const fontH = Math.hypot(t[2], t[3]) * scale
          lines.push({
            left: dx + vx * sx,
            right: dx + (vx + (item.width || 0) * scale) * sx,
            top: dy + (baselineY - fontH * 0.8) * sy,
            bottom: dy + (baselineY + fontH * 0.25) * sy,
            baseline: dy + (baselineY + fontH * 0.15) * sy,
            mid: dy + (baselineY - fontH * 0.35) * sy,
          })
        }
      })
      return lines
    }
    const content = contentRef.current
    if (!content) return []
    const lines: SnapLine[] = []
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
    let node: Node | null
    while ((node = walker.nextNode())) {
      if (!(node.textContent ?? '').trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const r of Array.from(range.getClientRects())) {
        if (r.width === 0 || r.height === 0) continue
        lines.push({
          left: r.left - origin.left,
          right: r.right - origin.left,
          top: r.top - origin.top,
          bottom: r.bottom - origin.top,
          baseline: r.bottom - 2 - origin.top,
          mid: (r.top + r.bottom) / 2 - origin.top,
        })
      }
    }
    return lines
  }, [kind])

  /** Segments horizontaux accrochés aux lignes de texte intersectées par le glissement. */
  const buildSnapSegments = useCallback((from: Pt, to: Pt, mode: StrokeMode, color: string, width: number): Stroke[] => {
    const yMin = Math.min(from.y, to.y)
    const yMax = Math.max(from.y, to.y)
    const x1 = Math.min(from.x, to.x)
    const x2 = Math.max(from.x, to.x)
    const lines = getSnapLines().filter((l) => yMax >= l.top && yMin <= l.bottom)
    const makeStroke = (sx: number, sy: number, ex: number): Stroke => {
      strokeSeqRef.current += 1
      return { id: strokeSeqRef.current, mode, color, width, points: [{ x: sx, y: sy }, { x: ex, y: sy }] }
    }
    if (lines.length === 0) {
      // Aucune ligne de texte (image, marges) : segment horizontal simple au départ.
      return x2 - x1 >= 2 ? [makeStroke(x1, from.y, x2)] : []
    }
    const strokes: Stroke[] = []
    for (const line of lines) {
      const sx = Math.max(x1, line.left)
      const ex = Math.min(x2, line.right)
      if (ex - sx < 2) continue
      strokes.push(makeStroke(sx, mode === 'underline' ? line.baseline : line.mid, ex))
    }
    return strokes
  }, [getSnapLines])

  const isSnapMode = editMode === 'underline' || editMode === 'strike'

  const onAnnotationDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editing) return
    e.preventDefault()
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* capture optionnelle */ }
    const pt = overlayPoint(e)
    if (isSnapMode) {
      dragStartRef.current = pt
      const segments = buildSnapSegments(pt, pt, editMode, strokeColor, strokeWidth)
      dragGroupRef.current = segments.map((s) => s.id)
      currentStrokeIdRef.current = segments[0]?.id ?? null
      setStrokes((prev) => [...prev, ...segments])
      return
    }
    strokeSeqRef.current += 1
    const stroke: Stroke = {
      id: strokeSeqRef.current,
      mode: editMode,
      color: editMode === 'highlight' ? '#facc15' : strokeColor,
      width: strokeWidth,
      points: [pt],
    }
    currentStrokeIdRef.current = stroke.id
    setStrokes((prev) => [...prev, stroke])
  }

  const onAnnotationMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editing) return
    const pt = overlayPoint(e)
    if (isSnapMode) {
      const start = dragStartRef.current
      if (!start) return
      const segments = buildSnapSegments(start, pt, editMode, strokeColor, strokeWidth)
      const previousIds = new Set(dragGroupRef.current)
      dragGroupRef.current = segments.map((s) => s.id)
      currentStrokeIdRef.current = segments[0]?.id ?? null
      setStrokes((prev) => [...prev.filter((s) => !previousIds.has(s.id)), ...segments])
      return
    }
    if (currentStrokeIdRef.current === null) return
    const id = currentStrokeIdRef.current
    setStrokes((prev) => prev.map((s) => {
      if (s.id !== id) return s
      const last = s.points[s.points.length - 1]
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1.5) return s
      return { ...s, points: [...s.points, pt] }
    }))
  }

  const onAnnotationUp = () => {
    currentStrokeIdRef.current = null
    dragStartRef.current = null
    dragGroupRef.current = []
  }

  const startEdit = (mode: StrokeMode) => {
    setEditMode(mode)
    setEditing(true)
    setSavedBanner(false)
    setConvertedToPdf(false)
    setSaveError('')
    setMenuOpen(false)
  }

  const exitEdit = () => {
    setEditing(false)
    setStrokes([])
    setSaveError('')
  }

  /**
   * PDF : annotations dessinées en vecteur dans le PDF d’origine (pdf-lib),
   * texte/images d’origine préservés. Repli raster jsPDF si le chargement échoue.
   */
  const bakePdfWithPdfLib = useCallback(async (currentStrokes: Stroke[], safeBase: string): Promise<File> => {
    if (!blobObj) throw new Error('Document source introuvable.')
    const container = pdfContainerRef.current
    const contentEl = contentRef.current
    if (!container || !contentEl) throw new Error('Aperçu introuvable.')
    const PDFLib: any = await import('pdf-lib')
    const pdfDoc = await PDFLib.PDFDocument.load(new Uint8Array(await blobObj.arrayBuffer()), { ignoreEncryption: true })
    if (pdfDoc.getPageCount() === 0) throw new Error('PDF illisible.')
    const wraps = Array.from(container.querySelectorAll<HTMLElement>('[data-page]'))
    if (wraps.length === 0) throw new Error('Pages non rendues.')
    const contentRect = contentEl.getBoundingClientRect()

    const ensureAlphaState = (page: any, alpha: number): any => {
      const key = `MedAnnot${Math.round(alpha * 1000)}`
      const gsRef = pdfDoc.context.register(pdfDoc.context.obj({ Type: 'ExtGState', CA: alpha, ca: alpha }))
      let resources = page.node.lookup(PDFLib.PDFName.of('Resources'))
      if (!resources) {
        resources = pdfDoc.context.obj({})
        page.node.set(PDFLib.PDFName.of('Resources'), pdfDoc.context.register(resources))
      }
      let extGStates = resources.lookup(PDFLib.PDFName.of('ExtGState'))
      if (!extGStates) {
        extGStates = pdfDoc.context.obj({})
        resources.set(PDFLib.PDFName.of('ExtGState'), pdfDoc.context.register(extGStates))
      }
      extGStates.set(PDFLib.PDFName.of(key), gsRef)
      return PDFLib.PDFName.of(key)
    }

    for (let i = 0; i < wraps.length && i < pdfDoc.getPageCount(); i++) {
      const wrap = wraps[i]
      const page = pdfDoc.getPage(i)
      const { width: pageW, height: pageH } = page.getSize()
      const wr = wrap.getBoundingClientRect()
      if (wr.width === 0 || wr.height === 0) continue
      const dx = wr.left - contentRect.left
      const dy = wr.top - contentRect.top
      const scaleX = pageW / wr.width
      const scaleY = pageH / wr.height
      const toPdfTop = (p: Pt) => ({ x: (p.x - dx) * scaleX, y: (p.y - dy) * scaleY })
      for (const stroke of currentStrokes) {
        const [r, g, b] = hexToRgbTuple(stroke.color)
        const displayWidth = stroke.mode === 'highlight' ? Math.max(10, stroke.width * 4)
          : stroke.mode === 'underline' || stroke.mode === 'strike' ? Math.max(2, stroke.width)
          : Math.max(1, stroke.width)
        const ops: any[] = []
        if (stroke.mode === 'highlight') {
          ops.push(PDFLib.pushGraphicsState(), PDFLib.setGraphicsState(ensureAlphaState(page, 0.42)))
        }
        ops.push(
          PDFLib.setStrokingRgbColor(r, g, b),
          PDFLib.setLineWidth(displayWidth * scaleX),
          PDFLib.setLineCap(PDFLib.LineCapStyle?.Round ?? 1),
          PDFLib.setLineJoin(PDFLib.LineJoinStyle?.Round ?? 1),
        )
        const pts = stroke.points
        const segments: Array<[number, number, number, number]> = []
        if (pts.length === 1) {
          const a = toPdfTop(pts[0])
          segments.push([a.x, a.y, a.x + 0.01, a.y + 0.01])
        } else {
          for (let s = 0; s + 1 < pts.length; s++) {
            const a = toPdfTop(pts[s])
            const c = toPdfTop(pts[s + 1])
            const clipped = clipSegmentToRect(a.x, a.y, c.x, c.y, pageW, pageH)
            if (clipped) segments.push(clipped)
          }
        }
        if (segments.length === 0) {
          if (stroke.mode === 'highlight') ops.push(PDFLib.popGraphicsState())
          continue
        }
        for (const [x1, yTop1, x2, yTop2] of segments) {
          ops.push(PDFLib.moveTo(x1, pageH - yTop1), PDFLib.lineTo(x2, pageH - yTop2), PDFLib.stroke())
        }
        if (stroke.mode === 'highlight') ops.push(PDFLib.popGraphicsState())
        page.pushOperators(...ops)
      }
    }
    const bytes: Uint8Array = await pdfDoc.save()
    const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
    return new File([blob], effectiveName.toLowerCase().endsWith('.pdf') ? effectiveName : `${safeBase}.pdf`, { type: 'application/pdf' })
  }, [blobObj, effectiveName])

  /* Enregistrement : cuisson des annotations dans un nouveau fichier */
  const bakeAnnotations = useCallback(async (): Promise<File> => {
    const currentStrokes = strokesRef.current
    const safeBase = baseName(effectiveName || doc?.name || 'document')
    if (kind === 'pdf') {
      try {
        return await bakePdfWithPdfLib(currentStrokes, safeBase)
      } catch { /* pdf-lib indisponible ou PDF illisible : repli raster ci-dessous */ }
    }
    if (kind === 'pdf') {
      const container = pdfContainerRef.current
      const contentEl = contentRef.current
      const { jsPDF } = await import('jspdf')
      let pdf: any = null
      const wraps = container ? Array.from(container.querySelectorAll<HTMLElement>('[data-page]')) : []
      const contentRect = contentEl?.getBoundingClientRect()
      for (let i = 0; i < wraps.length; i++) {
        const wrap = wraps[i]
        const canvasEl = wrap.querySelector('canvas') as HTMLCanvasElement | null
        if (!canvasEl) continue
        const work = document.createElement('canvas')
        work.width = canvasEl.width
        work.height = canvasEl.height
        const wctx = work.getContext('2d')
        if (!wctx) continue
        wctx.fillStyle = '#ffffff'
        wctx.fillRect(0, 0, work.width, work.height)
        wctx.drawImage(canvasEl, 0, 0)
        const wr = wrap.getBoundingClientRect()
        const dx = contentRect ? wr.left - contentRect.left : 0
        const dy = contentRect ? wr.top - contentRect.top : 0
        const scaleX = wr.width > 0 ? canvasEl.width / wr.width : 1
        const scaleY = wr.height > 0 ? canvasEl.height / wr.height : 1
        for (const stroke of currentStrokes) {
          drawStrokePath(wctx, stroke, (p) => ({ x: (p.x - dx) * scaleX, y: (p.y - dy) * scaleY }))
        }
        const sizePt = pdfPageSizesRef.current[i] ?? { w: canvasEl.width, h: canvasEl.height }
        const landscape = sizePt.w > sizePt.h
        if (!pdf) {
          pdf = new jsPDF({ unit: 'pt', format: [sizePt.w, sizePt.h], orientation: landscape ? 'landscape' : 'portrait' })
        } else {
          pdf.addPage([sizePt.w, sizePt.h], landscape ? 'landscape' : 'portrait')
        }
        pdf.addImage(work.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, sizePt.w, sizePt.h)
      }
      if (!pdf) throw new Error('Aucune page à enregistrer.')
      const blob: Blob = pdf.output('blob')
      return new File([blob], effectiveName.toLowerCase().endsWith('.pdf') ? effectiveName : `${safeBase}.pdf`, { type: 'application/pdf' })
    }

    if (kind === 'image') {
      const img = imageRef.current
      if (!img) throw new Error('Image introuvable.')
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth || img.width
      canvas.height = img.naturalHeight || img.height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Enregistrement impossible.')
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const contentEl = contentRef.current
      const ir = img.getBoundingClientRect()
      const cr = contentEl?.getBoundingClientRect()
      const dx = cr ? ir.left - cr.left : 0
      const dy = cr ? ir.top - cr.top : 0
      const scaleX = ir.width > 0 ? canvas.width / ir.width : 1
      const scaleY = ir.height > 0 ? canvas.height / ir.height : 1
      for (const stroke of currentStrokes) {
        drawStrokePath(ctx, stroke, (p) => ({ x: (p.x - dx) * scaleX, y: (p.y - dy) * scaleY }))
      }
      const lowerName = effectiveName.toLowerCase()
      const lowerMime = (effectiveMime ?? '').toLowerCase()
      let type = 'image/jpeg'
      let ext = 'jpg'
      if (lowerMime.includes('png') || lowerName.endsWith('.png')) { type = 'image/png'; ext = 'png' }
      else if (lowerMime.includes('webp') || lowerName.endsWith('.webp')) { type = 'image/webp'; ext = 'webp' }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92))
      if (!blob) throw new Error('Enregistrement impossible.')
      const fileName = lowerName.endsWith(`.${ext}`) || (ext === 'jpg' && lowerName.endsWith('.jpeg'))
        ? effectiveName
        : `${safeBase}.${ext}`
      return new File([blob], fileName, { type })
    }

    // Autres types : capture de l’aperçu rendu, annotations par-dessus, PDF via jsPDF.
    const contentEl = contentRef.current
    if (!contentEl) throw new Error('Aperçu introuvable.')
    const html2canvas = (await import('html2canvas')).default
    const overlayEl = overlayRef.current
    const snapshot = await html2canvas(contentEl, {
      backgroundColor: '#ffffff',
      scale: 1.2,
      logging: false,
      ignoreElements: (el: Element) => el === overlayEl,
    } as any)
    const sctx = snapshot.getContext('2d')
    if (sctx) {
      const scaleX = contentEl.offsetWidth > 0 ? snapshot.width / contentEl.offsetWidth : 1
      const scaleY = contentEl.offsetHeight > 0 ? snapshot.height / contentEl.offsetHeight : 1
      for (const stroke of currentStrokes) {
        drawStrokePath(sctx, stroke, (p) => ({ x: p.x * scaleX, y: p.y * scaleY }))
      }
    }
    const { jsPDF } = await import('jspdf')
    const pageW = 595
    const pageH = 842
    const sliceH = Math.max(1, Math.floor(snapshot.width * (pageH / pageW)))
    const pdf = new jsPDF({ unit: 'pt', format: [pageW, pageH], orientation: 'portrait' })
    let first = true
    for (let y = 0; y < snapshot.height; y += sliceH) {
      const h = Math.min(sliceH, snapshot.height - y)
      const part = document.createElement('canvas')
      part.width = snapshot.width
      part.height = h
      const pctx = part.getContext('2d')
      if (!pctx) continue
      pctx.fillStyle = '#ffffff'
      pctx.fillRect(0, 0, part.width, part.height)
      pctx.drawImage(snapshot, 0, y, snapshot.width, h, 0, 0, snapshot.width, h)
      if (!first) pdf.addPage([pageW, pageH], 'portrait')
      first = false
      pdf.addImage(part.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, pageW, pageH * (h / sliceH))
    }
    const blob: Blob = pdf.output('blob')
    return new File([blob], `${safeBase}.pdf`, { type: 'application/pdf' })
  }, [bakePdfWithPdfLib, doc?.name, effectiveMime, effectiveName, kind])

  const handleSave = async () => {
    if (saving || strokesRef.current.length === 0) return
    setSaving(true)
    setSaveError('')
    try {
      const file = await bakeAnnotations()
      if (message && onSaveDocument) {
        await onSaveDocument(message, file)
      } else {
        const url = URL.createObjectURL(file)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 4000)
      }
      setStrokes([])
      setEditing(false)
      setConvertedToPdf(kind !== 'pdf' && kind !== 'image' && file.type === 'application/pdf')
      setSavedBanner(true)
      if (message) {
        setOverride({ forId: message.id, name: file.name, mimeType: file.type || undefined, size: file.size })
        setReloadNonce((n) => n + 1)
      }
      notify?.(t('messaging.viewer.saved', 'Modifications enregistrées'))
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status
      setSaveError(status === 403
        ? t('messaging.viewer.replaceForbidden', 'Seul l’expéditeur de ce document peut le modifier.')
        : t('messaging.viewer.saveError', 'L’enregistrement a échoué. Vos annotations sont toujours là, réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  if (!doc) return null

  const zoomIn = () => setZoom((z) => Math.min(300, z + 25))
  const zoomOut = () => setZoom((z) => Math.max(50, z - 25))
  const goPage = (next: number) => {
    const target = Math.max(1, Math.min(pageCount ?? next, next))
    if (kind === 'pdf') scrollToPdfPage(target)
    else setPage(target)
  }

  const goMatch = (delta: number) => {
    if (pdfMatchPages.length === 0) return
    const next = (matchIndex + delta + pdfMatchPages.length) % pdfMatchPages.length
    setMatchIndex(next)
    scrollToPdfPage(pdfMatchPages[next])
  }

  const archiveExt = (effectiveName.split('.').pop() || '').toLowerCase()
  const isRar7z = kind === 'archive' && (archiveExt === 'rar' || archiveExt === '7z')
  const showGracefulCard = failed || engineFailed || kind === 'other' || (kind === 'archive' && (!isRar7z || archiveFailed))
  const extLabel = (effectiveName.split('.').pop() || effectiveMime || '').toUpperCase().slice(0, 8)
  const pagesLabel = kind === 'pdf' && pageCount ? `${pageCount} ${t('messaging.viewer.pagesLabel', 'pages')}` : sheetNames.length ? `${sheetNames.length} ${t('messaging.viewer.pagesLabel', 'pages')}` : ''

  const renderCell = (cell: string) => {
    if (!findQuery.trim()) return cell
    const parts = highlightedParts(cell)
    if (typeof parts === 'string') return parts
    return parts.map((part, i) => (part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>))
  }

  return (
    <div className={styles.viewer} role="dialog" aria-modal="true" aria-label={doc.name}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <UserAvatar user={{ photoProfil: senderPhoto, prenom: senderLabel }} size={42} />
          <div className={styles.headerTitles}>
            <span className={styles.headerTitle}>{senderLabel} · {effectiveName || doc.name}</span>
            <span className={styles.headerSub}>{dateLabel}</span>
          </div>
        </div>
        <div className={styles.headerActions}>
          {editable && (
            <div className={styles.menuWrap}>
              <button type="button" className={styles.editPill} onClick={() => setMenuOpen((v) => !v)}>
                <Pencil size={16} /> <span>{kind === 'pdf' ? t('messaging.viewer.editPdf', 'Modifier le PDF') : t('messaging.viewer.editDocument', 'Modifier le document')}</span> <ChevronDown size={15} />
              </button>
              {menuOpen && (
                <div className={styles.menu}>
                  <button type="button" onClick={() => startEdit('draw')}><PenLine size={17} /> {t('messaging.viewer.draw', 'Dessiner')}</button>
                  <button type="button" onClick={() => startEdit('highlight')}><Highlighter size={17} /> {t('messaging.viewer.highlight', 'Surligner')}</button>
                  <button type="button" onClick={() => startEdit('underline')}><Underline size={17} /> {t('messaging.viewer.underline', 'Souligner')}</button>
                  <button type="button" onClick={() => startEdit('strike')}><Strikethrough size={17} /> {t('messaging.viewer.strike', 'Barrer')}</button>
                  {kind === 'pdf' && (
                    <a href={ACROBAT_URL} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}>
                      <ExternalLink size={17} />
                      <span>
                        {t('messaging.viewer.editTextImages', 'Modifier le texte et les images')}
                        <small className={styles.menuHint}>{t('messaging.viewer.openAcrobatHint', 'Ouvre Acrobat dans un nouvel onglet')}</small>
                      </span>
                    </a>
                  )}
                  {objectUrl && <a href={objectUrl} download={effectiveName || doc.name} onClick={() => setMenuOpen(false)}><Download size={17} /> {t('messaging.download', 'Télécharger')}</a>}
                  {objectUrl && <a href={objectUrl} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}><ExternalLink size={17} /> {t('messaging.viewer.openTab', 'Ouvrir dans un nouvel onglet')}</a>}
                </div>
              )}
            </div>
          )}
          <button type="button" className={styles.iconBtn} title={t('messaging.viewer.find', 'Rechercher dans le document')} aria-label={t('messaging.viewer.find', 'Rechercher dans le document')} onClick={() => setFindOpen((v) => !v)}>
            <Search size={20} />
          </button>
          <button type="button" className={`${styles.iconBtn} ${detailsOpen ? styles.iconBtnActive : ''}`} title={t('messaging.viewer.details', 'Détails du document')} aria-label={t('messaging.viewer.details', 'Détails du document')} onClick={() => setDetailsOpen((v) => !v)}>
            <Info size={20} />
          </button>
          {message && (
            <button type="button" className={`${styles.iconBtn} ${important ? styles.iconBtnActive : ''}`} title={t('messaging.important', 'Marquer comme important')} aria-label={t('messaging.important', 'Marquer comme important')} onClick={() => onToggleImportant(message)}>
              <Star size={20} fill={important ? '#f5c518' : 'none'} color={important ? '#f5c518' : undefined} />
            </button>
          )}
          {message && (
            <button type="button" className={`${styles.iconBtn} ${pinned ? styles.iconBtnActive : ''}`} title={pinned ? t('messaging.unpin', 'Désépingler') : t('messaging.pin', 'Épingler')} aria-label={pinned ? t('messaging.unpin', 'Désépingler') : t('messaging.pin', 'Épingler')} onClick={() => onPinToggle(message)}>
              <Pin size={20} />
            </button>
          )}
          {message && (
            <div className={styles.menuWrap}>
              <button type="button" className={styles.iconBtn} title={t('messaging.react', 'Réagir')} aria-label={t('messaging.react', 'Réagir')} onClick={() => setReactOpen((v) => !v)}>
                <Smile size={20} />
              </button>
              {reactOpen && (
                <div className={styles.reactRow}>
                  {DOC_EMOJIS.map((emoji) => (
                    <button key={emoji} type="button" onClick={() => { onReact(message, emoji); setReactOpen(false) }}>{emoji}</button>
                  ))}
                </div>
              )}
            </div>
          )}
          {message && (
            <button type="button" className={styles.iconBtn} title={t('messaging.forward', 'Transférer')} aria-label={t('messaging.forward', 'Transférer')} onClick={() => onForward(message)}>
              <WhatsAppForwardIcon />
            </button>
          )}
          {objectUrl && (
            <a className={styles.iconBtn} href={objectUrl} download={effectiveName || doc.name} title={t('messaging.download', 'Télécharger')} aria-label={t('messaging.download', 'Télécharger')}>
              <Download size={20} />
            </a>
          )}
          <button type="button" className={styles.iconBtn} title={t('messaging.close', 'Fermer')} aria-label={t('messaging.close', 'Fermer')} onClick={onClose}>
            <X size={22} />
          </button>
        </div>
      </header>

      {findOpen && (
        <div className={styles.findBar}>
          <Search size={16} />
          <input ref={findInputRef} value={findQuery} onChange={(e) => { setFindQuery(e.target.value); setMatchIndex(0) }} placeholder={t('messaging.viewer.findPlaceholder', 'Rechercher dans le document')} />
          {findQuery.trim() && <span>{kind === 'pdf' && pdfMatchPages.length > 0 ? `${matchIndex + 1}/${pdfMatchPages.length}` : findMatches}</span>}
          {kind === 'pdf' && pdfMatchPages.length > 0 && (
            <>
              <button type="button" onClick={() => goMatch(-1)} aria-label={t('messaging.viewer.prevPage', 'Page précédente')}><ChevronUp size={16} /></button>
              <button type="button" onClick={() => goMatch(1)} aria-label={t('messaging.viewer.nextPage', 'Page suivante')}><ChevronDown size={16} /></button>
            </>
          )}
          <button type="button" onClick={() => { setFindOpen(false); setFindQuery('') }}><X size={16} /></button>
        </div>
      )}

      {savedBanner && (
        <div className={styles.savedBanner} role="status">
          <Check size={17} /> {t('messaging.viewer.saved', 'Modifications enregistrées')}{convertedToPdf && <> — {t('messaging.viewer.convertedToPdf', 'enregistré au format PDF')}</>}
          <button type="button" onClick={() => setSavedBanner(false)} aria-label={t('messaging.close', 'Fermer')}><X size={15} /></button>
        </div>
      )}

      <div className={styles.body}>
        {loading ? (
          <div className={styles.centerState}><Loader2 size={34} className={styles.spin} /> {t('messaging.loading', 'Chargement…')}</div>
        ) : failed || !objectUrl ? (
          <div className={styles.centerState}>
            <span className={styles.unknownIcon}><FileText size={44} /></span>
            <p>{effectiveName || doc.name}</p>
            <p>{t('messaging.viewer.loadError', 'Impossible d’ouvrir ce document.')}</p>
            <a href={doc.url} target="_blank" rel="noreferrer" className={styles.openLink}><ExternalLink size={16} /> {t('messaging.viewer.openTab', 'Ouvrir dans un nouvel onglet')}</a>
          </div>
        ) : kind === 'video' ? (
          <video src={objectUrl} controls className={styles.video} />
        ) : kind === 'audio' ? (
          <div className={styles.centerState}><audio src={objectUrl} controls style={{ width: 'min(560px, 90%)' }} /></div>
        ) : showGracefulCard ? (
          <div className={styles.centerState}>
            <span className={styles.unknownIcon}>{kind === 'archive' || kind === 'zip' ? <FileArchive size={44} /> : <FileText size={44} />}</span>
            <strong className={styles.unknownName}>{effectiveName || doc.name}</strong>
            <span>{[extLabel, formatSize(effectiveSize ?? blobObj?.size)].filter(Boolean).join(' · ') || t('messaging.viewer.noPreview', 'Aucun aperçu disponible pour ce fichier.')}</span>
            <a href={objectUrl} download={effectiveName || doc.name} className={styles.openLink}><Download size={16} /> {t('messaging.download', 'Télécharger')}</a>
            <a href={objectUrl} target="_blank" rel="noreferrer" className={styles.openSecondary}><ExternalLink size={16} /> {t('messaging.viewer.openTab', 'Ouvrir dans un nouvel onglet')}</a>
          </div>
        ) : (
          <div ref={scrollRef} className={styles.scrollArea}>
            <div ref={contentRef} className={`${styles.contentWrap} ${kind === 'pdf' || kind === 'image' ? '' : styles.contentWide}`}>
              {kind === 'pdf' && (
                <div ref={pdfContainerRef} className={styles.pdfPages} />
              )}
              {kind === 'image' && (
                <img ref={imageRef} src={objectUrl} alt={effectiveName || doc.name} className={styles.image} style={{ width: `${zoom}%`, maxWidth: 'none' }} />
              )}
              {kind === 'csv' && (
                <div className={`${styles.textScrollInner} ${styles.docRender}`}>
                  <table className={styles.csvTable}>
                    <tbody>
                      {csvRows.slice(0, 200).map((row, i) => (
                        <tr key={i}>{row.slice(0, 30).map((cell, j) => (i === 0 ? <th key={j}>{renderCell(cell)}</th> : <td key={j}>{renderCell(cell)}</td>))}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {kind === 'text' && (
                <pre className={styles.textScrollInner}>{Array.isArray(highlightedText) ? highlightedText.map((part, i) => part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>) : highlightedText}</pre>
              )}
              {kind === 'sheet' && (
                <div className={`${styles.sheetArea} ${styles.docRender}`}>
                  {sheetNames.length > 1 && (
                    <div className={styles.sheetTabs}>
                      {sheetNames.map((name) => (
                        <button key={name} type="button" className={name === activeSheet ? styles.sheetTabActive : ''} onClick={() => setActiveSheet(name)}>{name}</button>
                      ))}
                    </div>
                  )}
                  <div ref={genericRef} className={styles.sheetHolder} />
                </div>
              )}
              {kind === 'docx' && (
                <div ref={genericRef} className={`${styles.docxArea} ${styles.docRender}`} />
              )}
              {kind === 'slides' && (
                <div className={`${styles.slidesArea} ${styles.docRender}`}>
                  {slides.map((slide, i) => (
                    <div key={i} className={styles.slideCard}>
                      <div className={styles.slideHead}>{slide.title}</div>
                      {slide.lines.map((line, j) => (j === 0 ? <strong key={j} className={styles.slideTitle}>{line}</strong> : <span key={j} className={styles.slideLine}>{line}</span>))}
                    </div>
                  ))}
                </div>
              )}
              {kind === 'odt' && odtRows.length > 0 && (
                <div className={`${styles.textScrollInner} ${styles.docRender}`}>
                  <table className={styles.csvTable}>
                    <tbody>
                      {odtRows.map((row, i) => (
                        <tr key={i}>{row.slice(0, 30).map((cell, j) => (i === 0 ? <th key={j}>{renderCell(cell)}</th> : <td key={j}>{renderCell(cell)}</td>))}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {kind === 'odt' && odtRows.length === 0 && (
                <div className={styles.odtArea}>
                  {odtParas.map((para, i) => <p key={i}>{para}</p>)}
                </div>
              )}
              {kind === 'zip' && (
                <div className={styles.zipArea}>
                  <p className={styles.zipHead}>{zipTotal > 0 ? `${zipTotal} ${t('messaging.viewer.archiveContents', 'Contenu de l’archive')}` : ''}</p>
                  <ul className={styles.zipList}>
                    {zipEntries.map((entry, i) => (
                      <li key={i}><span>{entry.name}</span><small>{formatSize(entry.size)}</small></li>
                    ))}
                  </ul>
                </div>
              )}
              {isRar7z && (
                <div className={styles.zipArea}>
                  <p className={styles.zipHead}>{archiveTotal > 0 ? `${archiveTotal} ${t('messaging.viewer.archiveContents', 'Contenu de l’archive')}` : ''}</p>
                  <ul className={styles.zipList}>
                    {archiveEntries.map((entry, i) => (
                      <li key={i}><span>{entry.name}</span><small>{formatSize(entry.size)}</small></li>
                    ))}
                  </ul>
                </div>
              )}
              {(editing || strokes.length > 0) && (
                <canvas
                  ref={overlayRef}
                  className={styles.annotationCanvas}
                  style={{ pointerEvents: editing ? 'auto' : 'none', cursor: editing ? 'crosshair' : 'default' }}
                  onPointerDown={onAnnotationDown}
                  onPointerMove={onAnnotationMove}
                  onPointerUp={onAnnotationUp}
                  onPointerCancel={onAnnotationUp}
                />
              )}
            </div>
          </div>
        )}

        {kind === 'pdf' && !loading && objectUrl && (
          <div className={styles.pageRail}>
            <input className={styles.pageInput} value={page} inputMode="numeric" aria-label={t('messaging.viewer.page', 'Page')}
              onChange={(e) => { const n = Number(e.target.value); if (n > 0) goPage(n) }} />
            {pageCount !== null && <span className={styles.pageTotal}>{pageCount}</span>}
            <span className={styles.railDivider} />
            <button type="button" onClick={() => goPage(page - 1)} disabled={page <= 1} aria-label={t('messaging.viewer.prevPage', 'Page précédente')}><ChevronUp size={18} /></button>
            <button type="button" onClick={() => goPage(page + 1)} disabled={pageCount !== null && page >= pageCount} aria-label={t('messaging.viewer.nextPage', 'Page suivante')}><ChevronDown size={18} /></button>
            <span className={styles.railDivider} />
            <button type="button" onClick={zoomIn} aria-label={t('messaging.viewer.zoomIn', 'Zoomer')}><ZoomIn size={18} /></button>
            <button type="button" onClick={zoomOut} aria-label={t('messaging.viewer.zoomOut', 'Dézoomer')}><ZoomOut size={18} /></button>
          </div>
        )}

        {kind === 'image' && !loading && objectUrl && (
          <div className={styles.pageRail}>
            <button type="button" onClick={zoomIn} aria-label={t('messaging.viewer.zoomIn', 'Zoomer')}><ZoomIn size={18} /></button>
            <button type="button" onClick={zoomOut} aria-label={t('messaging.viewer.zoomOut', 'Dézoomer')}><ZoomOut size={18} /></button>
          </div>
        )}

        {detailsOpen && (
          <aside className={styles.detailsPanel} aria-label={t('messaging.viewer.details', 'Détails du document')}>
            <div className={styles.detailsHead}>
              <strong>{t('messaging.viewer.details', 'Détails du document')}</strong>
              <button type="button" onClick={() => setDetailsOpen(false)} aria-label={t('messaging.close', 'Fermer')}><X size={18} /></button>
            </div>
            <dl className={styles.detailsList}>
              <div><dt>{t('messaging.viewer.docMetaName', 'Nom du fichier')}</dt><dd>{effectiveName || doc.name}</dd></div>
              <div><dt>{t('messaging.viewer.docMetaType', 'Type')}</dt><dd>{extLabel || effectiveMime || kind}</dd></div>
              <div><dt>{t('messaging.viewer.docMetaSize', 'Taille')}</dt><dd>{formatSize(effectiveSize ?? blobObj?.size) || ''}</dd></div>
              {pagesLabel && <div><dt>{t('messaging.viewer.page', 'Page')}</dt><dd>{pagesLabel}</dd></div>}
              {sheetNames.length > 0 && <div><dt>{t('messaging.viewer.sheetLabel', 'Feuille')}</dt><dd>{activeSheet}</dd></div>}
              <div><dt>{t('messaging.viewer.docMetaSender', 'Expéditeur')}</dt><dd>{senderLabel}</dd></div>
              <div><dt>{t('messaging.viewer.docMetaDate', 'Date')}</dt><dd>{dateLabel}</dd></div>
            </dl>
          </aside>
        )}

        {editing && (
          <div className={styles.editBar}>
            <div className={styles.editModes} role="group" aria-label={t('messaging.viewer.editDocument', 'Modifier le document')}>
              <button type="button" className={editMode === 'draw' ? styles.editModeActive : ''} onClick={() => setEditMode('draw')} title={t('messaging.viewer.draw', 'Dessiner')}><PenLine size={17} /></button>
              <button type="button" className={editMode === 'highlight' ? styles.editModeActive : ''} onClick={() => setEditMode('highlight')} title={t('messaging.viewer.highlight', 'Surligner')}><Highlighter size={17} /></button>
              <button type="button" className={editMode === 'underline' ? styles.editModeActive : ''} onClick={() => setEditMode('underline')} title={t('messaging.viewer.underline', 'Souligner')}><Underline size={17} /></button>
              <button type="button" className={editMode === 'strike' ? styles.editModeActive : ''} onClick={() => setEditMode('strike')} title={t('messaging.viewer.strike', 'Barrer')}><Strikethrough size={17} /></button>
            </div>
            <span className={styles.editDivider} />
            <div className={styles.editColors}>
              {ANNOTATION_COLORS.map((color) => (
                <button key={color} type="button" className={strokeColor === color ? styles.colorSwatchActive : ''} style={{ background: color }} onClick={() => setStrokeColor(color)} aria-label={color} />
              ))}
              <input type="color" value={strokeColor} onChange={(e) => setStrokeColor(e.target.value)} aria-label={t('messaging.viewer.annotationColor', 'Couleur du trait')} className={styles.colorInput} />
            </div>
            <input type="range" min={1} max={12} value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} aria-label={t('messaging.viewer.annotationSize', 'Épaisseur du trait')} className={styles.widthRange} />
            <button type="button" className={styles.editBarBtn} disabled={strokes.length === 0} onClick={() => setStrokes((prev) => prev.slice(0, -1))} title={t('messaging.viewer.undoAnnotation', 'Annuler le dernier trait')}><Undo2 size={17} /></button>
            <button type="button" className={styles.editBarBtn} disabled={strokes.length === 0} onClick={() => setStrokes([])} title={t('messaging.viewer.clearAnnotations', 'Tout effacer')}><Trash2 size={17} /></button>
            <span className={styles.editDivider} />
            <button type="button" className={styles.saveBtn} disabled={saving || strokes.length === 0} onClick={() => void handleSave()}>
              {saving ? <Loader2 size={16} className={styles.spin} /> : <Save size={16} />}
              {saving ? t('messaging.viewer.saving', 'Enregistrement…') : t('messaging.viewer.saveModifications', 'Enregistrer les modifications')}
            </button>
            <button type="button" className={styles.editBarBtnText} disabled={saving} onClick={exitEdit}>{t('messaging.viewer.exitEdit', 'Fermer l’édition')}</button>
          </div>
        )}
        {saveError && editing && (
          <div className={styles.saveErrorBanner} role="alert">
            <span>{saveError}</span>
            <button type="button" onClick={() => void handleSave()} disabled={saving}>{t('messaging.viewer.saveModifications', 'Enregistrer les modifications')}</button>
          </div>
        )}

        {hasPrevDoc && docIndex >= 0 && (
          <button type="button" className={`${styles.docNav} ${styles.docNavLeft}`} onClick={() => onNavigate(documents[docIndex - 1])} aria-label={t('messaging.viewer.prevDoc', 'Document précédent')}><ChevronLeft size={22} /></button>
        )}
        {hasNextDoc && docIndex >= 0 && (
          <button type="button" className={`${styles.docNav} ${styles.docNavRight}`} onClick={() => onNavigate(documents[docIndex + 1])} aria-label={t('messaging.viewer.nextDoc', 'Document suivant')}><ChevronRight size={22} /></button>
        )}
      </div>
    </div>
  )
}
