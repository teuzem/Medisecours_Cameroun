/**
 * Moteur d’aperçu de documents pour l’écran d’envoi, par type de fichier.
 * Chaque moteur est isolé : un échec ou un type non pris en charge
 * retombe sur le visuel « Aucun aperçu disponible » sans casser l’envoi.
 * PDF : traité par pdfjs dans le composant (première page en image).
 */

export type DocPreviewKind = 'docx' | 'sheet' | 'csv' | 'text' | 'slides' | 'odt' | 'zip' | 'other'

const MAX_BYTES = 25 * 1024 * 1024
const MAX_TEXT_BYTES = 10 * 1024 * 1024

function extensionOf(name: string): string {
  return (name.split('.').pop() || '').toLowerCase()
}

export function docPreviewKind(file: File): DocPreviewKind {
  const ext = extensionOf(file.name)
  const mime = file.type.toLowerCase()
  if (ext === 'docx' || mime.includes('wordprocessingml')) return 'docx'
  if (ext === 'xlsx' || ext === 'xls' || mime.includes('spreadsheetml') || mime.includes('ms-excel')) return 'sheet'
  if (ext === 'csv' || mime === 'text/csv') return 'csv'
  if (ext === 'pptx' || ext === 'ppt' || mime.includes('presentationml') || mime.includes('ms-powerpoint')) return 'slides'
  if (ext === 'odt' || mime === 'application/vnd.oasis.opendocument.text') return 'odt'
  if (ext === 'zip' || mime === 'application/zip' || mime === 'application/x-zip-compressed') return 'zip'
  if (ext === 'txt' || ext === 'md' || ext === 'rtf' || mime.startsWith('text/')) return 'text'
  // Anciens formats binaires (.doc) : pas de moteur fiable côté navigateur.
  return 'other'
}

/** Petit pictogramme de type document (Word bleu, Excel vert, PDF rouge…). */
export function docTypeMeta(file: File): { label: string; color: string } {
  const ext = extensionOf(file.name)
  switch (ext) {
    case 'doc': case 'docx': return { label: 'W', color: '#2b579a' }
    case 'xls': case 'xlsx': case 'csv': return { label: 'X', color: '#217346' }
    case 'ppt': case 'pptx': return { label: 'P', color: '#d24726' }
    case 'pdf': return { label: 'PDF', color: '#d92d20' }
    case 'zip': case 'rar': case '7z': return { label: 'ZIP', color: '#8a6d1d' }
    case 'txt': case 'md': case 'rtf': return { label: 'TXT', color: '#6b7280' }
    case 'odt': case 'ods': case 'odp': return { label: 'ODF', color: '#0f7a6d' }
    default: return { label: 'DOC', color: '#8696a0' }
  }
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

async function renderDocx(file: File, container: HTMLElement): Promise<boolean> {
  const { renderAsync } = await import('docx-preview')
  const buf = await file.arrayBuffer()
  await renderAsync(buf, container, undefined, { inWrapper: true, ignoreHeight: true })
  return container.childElementCount > 0
}

async function renderSheet(file: File, container: HTMLElement): Promise<boolean> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const name = wb.SheetNames[0]
  if (!name) return false
  const ws = wb.Sheets[name]
  const title = document.createElement('div')
  title.className = 'docSheetName'
  title.textContent = name
  const holder = document.createElement('div')
  holder.innerHTML = XLSX.utils.sheet_to_html(ws)
  container.append(title, holder)
  return holder.querySelector('table') !== null
}

export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const input = text.slice(0, 500_000)
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === delimiter) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++
      row.push(cell); cell = ''
      rows.push(row); row = []
      if (rows.length >= 200) break
    } else cell += ch
  }
  if ((cell !== '' || row.length > 0) && rows.length < 200) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

function buildTable(rows: string[][]): HTMLTableElement {
  const table = document.createElement('table')
  rows.forEach((cells, ri) => {
    const tr = document.createElement('tr')
    cells.slice(0, 30).forEach((value) => {
      const td = document.createElement(ri === 0 ? 'th' : 'td')
      td.textContent = value
      tr.appendChild(td)
    })
    table.appendChild(tr)
  })
  return table
}

async function renderText(file: File, container: HTMLElement): Promise<boolean> {
  const ext = extensionOf(file.name)
  let text = await file.text()
  if (ext === 'rtf') {
    text = text
      .replace(/\\par[d]?/g, '\n')
      .replace(/\{\\[^}]*\}/g, '')
      .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
      .replace(/[{}]/g, '')
  }
  const pre = document.createElement('pre')
  pre.textContent = text.length > 200_000 ? `${text.slice(0, 200_000)}…` : text
  container.appendChild(pre)
  return text.trim().length > 0
}

async function renderSlides(file: File, container: HTMLElement): Promise<boolean> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(file)
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)/)?.[1] ?? '0', 10)
      const nb = parseInt(b.match(/slide(\d+)/)?.[1] ?? '0', 10)
      return na - nb
    })
  if (slidePaths.length === 0) return false
  for (const [index, path] of slidePaths.slice(0, 30).entries()) {
    const xml = await zip.file(path)?.async('string')
    if (!xml) continue
    const texts = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decodeEntities(m[1])).filter((t) => t.trim() !== '')
    const card = document.createElement('div')
    card.className = 'docSlide'
    const head = document.createElement('div')
    head.className = 'docSlideHead'
    head.textContent = `Diapositive ${index + 1}`
    card.appendChild(head)
    texts.forEach((t, i) => {
      const line = document.createElement(i === 0 ? 'strong' : 'span')
      line.className = i === 0 ? 'docSlideTitle' : 'docSlideLine'
      line.textContent = t
      card.appendChild(line)
    })
    container.appendChild(card)
  }
  return container.childElementCount > 0
}

async function renderOdt(file: File, container: HTMLElement): Promise<boolean> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(file)
  const entry = zip.file('content.xml')
  if (!entry) return false
  const xml = await entry.async('string')
  const chunks = xml.split(/<\/(?:text:p|text:h)>/)
  let count = 0
  for (const chunk of chunks) {
    const text = stripTags(chunk).trim()
    if (!text) continue
    const p = document.createElement('p')
    p.className = 'docOdtPara'
    p.textContent = text
    container.appendChild(p)
    count++
    if (count >= 200) break
  }
  return count > 0
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`
}

async function renderZip(file: File, container: HTMLElement): Promise<boolean> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(file)
  const entries = Object.values(zip.files).filter((f) => !f.dir)
  if (entries.length === 0) return false
  const head = document.createElement('p')
  head.className = 'docZipHead'
  head.textContent = `${entries.length} fichier${entries.length > 1 ? 's' : ''} dans l’archive`
  container.appendChild(head)
  const list = document.createElement('ul')
  list.className = 'docZipList'
  entries.slice(0, 100).forEach((entry) => {
    const li = document.createElement('li')
    const name = document.createElement('span')
    name.textContent = entry.name
    const size = document.createElement('small')
    size.textContent = formatBytes((entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0)
    li.append(name, size)
    list.appendChild(li)
  })
  container.appendChild(list)
  return true
}

/**
 * Rend l’aperçu du document dans le conteneur fourni.
 * Retourne false si aucun moteur ne peut afficher ce fichier.
 */
const renderCounters = new WeakMap<object, number>()

export async function renderDocumentPreview(file: File, container: HTMLElement): Promise<boolean> {
  // Jetons par conteneur : si deux rendus se chevauchent (double effet
  // React), seul le dernier est commis — jamais de contenu en double.
  const token = (renderCounters.get(container) ?? 0) + 1
  renderCounters.set(container, token)
  container.innerHTML = ''
  const kind = docPreviewKind(file)
  if (kind === 'other') return false
  if (file.size > MAX_BYTES) return false
  if ((kind === 'text' || kind === 'csv') && file.size > MAX_TEXT_BYTES) return false
  const staging = document.createElement('div')
  container.appendChild(staging)
  let ok = false
  try {
    switch (kind) {
      case 'docx': ok = await renderDocx(file, staging); break
      case 'sheet': {
        if (extensionOf(file.name) === 'csv') return false
        ok = await renderSheet(file, staging)
        break
      }
      case 'csv': {
        const rows = parseCsv(await file.text())
        if (rows.length > 0) { staging.appendChild(buildTable(rows)); ok = true }
        break
      }
      case 'text': ok = await renderText(file, staging); break
      case 'slides': ok = await renderSlides(file, staging); break
      case 'odt': ok = await renderOdt(file, staging); break
      case 'zip': ok = await renderZip(file, staging); break
      default: ok = false
    }
  } catch {
    ok = false
  }
  if (renderCounters.get(container) !== token) {
    staging.remove()
    return false
  }
  if (!ok) {
    container.innerHTML = ''
    return false
  }
  container.innerHTML = ''
  while (staging.firstChild) container.appendChild(staging.firstChild)
  staging.remove()
  return true
}
