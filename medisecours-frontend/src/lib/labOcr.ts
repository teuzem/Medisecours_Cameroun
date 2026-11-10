/**
 * Lecture des bulletins de laboratoire.
 *
 * Deux chemins, dans cet ordre :
 *  1. un PDF contient déjà du texte (bulletin numérique) : on le lit
 *     directement, sans OCR, donc sans perte de fidélité ;
 *  2. un scan ou une photo : on améliore le contraste, on agrandit
 *     raisonnablement, puis Tesseract reconnaît le texte en français et en
 *     anglais. Le PDF scanné est rendu page par page avant reconnaissance.
 *
 * Le résultat brut reste modifiable dans l'interface : l'OCR propose, le
 * technicien valide. C'est la seule façon honnête de traiter un bulletin.
 */

export type OcrOutcome = {
  text: string
  confidence: number
  pages: number
  usedOcr: boolean
  engine: 'pdf-text' | 'tesseract'
}

export type OcrResultLine = {
  code: string
  libelle: string
  valeur: string
  unite: string
  reference: string
  interpretation: 'NORMAL' | 'HAUT' | 'BAS' | 'ANORMAL' | ''
}

type ProgressHandler = (message: string, ratio: number) => void

const KNOWN_ANALYTES: Array<{ code: string; label: RegExp; name: string }> = [
  { code: 'HGB', label: /h[ée]moglobine|\bhb\b/i, name: 'Hémoglobine' },
  { code: 'GR', label: /h[ée]maties|globules rouges/i, name: 'Hématies' },
  { code: 'GB', label: /leucocytes|globules blancs/i, name: 'Leucocytes' },
  { code: 'PLT', label: /plaquettes/i, name: 'Plaquettes' },
  { code: 'HCT', label: /h[ée]matocrite/i, name: 'Hématocrite' },
  { code: 'VGM', label: /\bvgm\b|volume globulaire moyen/i, name: 'VGM' },
  { code: 'TCMH', label: /\btcmh\b|\bccmh\b/i, name: 'TCMH' },
  { code: 'GLY', label: /glyc[ée]mie/i, name: 'Glycémie' },
  { code: 'CREA', label: /cr[ée]atinine/i, name: 'Créatinine' },
  { code: 'UREE', label: /ur[ée]e/i, name: 'Urée' },
  { code: 'ASAT', label: /\basat\b|\bsgot\b/i, name: 'ASAT' },
  { code: 'ALAT', label: /\balat\b|\bsgpt\b/i, name: 'ALAT' },
  { code: 'BILI', label: /bilirubine/i, name: 'Bilirubine' },
  { code: 'CRP', label: /\bcrp\b|prot[ée]ine c r[ée]active/i, name: 'CRP' },
  { code: 'VS', label: /\bvs\b|vitesse de s[ée]dimentation/i, name: 'VS' },
  { code: 'CHOL', label: /cholest[ée]rol total/i, name: 'Cholestérol total' },
  { code: 'HDL', label: /\bhdl\b/i, name: 'Cholestérol HDL' },
  { code: 'LDL', label: /\bldl\b/i, name: 'Cholestérol LDL' },
  { code: 'TG', label: /triglyc[ée]rides/i, name: 'Triglycérides' },
  { code: 'TSH', label: /\btsh\b/i, name: 'TSH' },
  { code: 'T3', label: /\bt3\b|triiodothyronine/i, name: 'T3' },
  { code: 'T4', label: /\bt4\b|thyroxine/i, name: 'T4' },
  { code: 'HBSAG', label: /antig[èe]ne hbs|\bhbsag\b/i, name: 'Antigène HBs' },
  { code: 'ANTIHBS', label: /anticorps anti-hbs|anti-hbs/i, name: 'Anticorps anti-HBs' },
  { code: 'HIV', label: /\bhiv\b|\bvih\b/i, name: 'Sérologie VIH' },
  { code: 'PAL', label: /phosphatases? alcalines?/i, name: 'Phosphatases alcalines' },
  { code: 'GGT', label: /\bggt\b|gamma[- ]gt/i, name: 'Gamma GT' },
  { code: 'ALB', label: /albumine/i, name: 'Albumine' },
  { code: 'NA', label: /sodium|\bna\+?\b/i, name: 'Sodium' },
  { code: 'K', label: /potassium|\bk\+?\b/i, name: 'Potassium' },
  { code: 'CL', label: /chlore|\bcl-?\b/i, name: 'Chlore' },
  { code: 'CA', label: /calcium|\bca2?\+?\b/i, name: 'Calcium' },
]

function normalizeText(value: string): string {
  return value
    .replace(/\u00a0/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanLine(value: string): string {
  return normalizeText(value)
    .replace(/^[•·*\-\u2013\u2014]+\s*/, '')
    .replace(/^\d{1,2}[.)]\s+/, '')
}

function parseNumber(value: string): number | null {
  const normalized = value.replace(/\s/g, '').replace(',', '.')
  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function interpretationFor(value: string, reference: string): OcrResultLine['interpretation'] {
  const numericValue = parseNumber(value.replace(/[<>]/g, ''))
  const range = reference.match(/(\d+(?:[.,]\d+)?)\s*[-\u2013]\s*(\d+(?:[.,]\d+)?)/)
  if (numericValue === null || !range) return ''

  const low = parseNumber(range[1])
  const high = parseNumber(range[2])
  if (low === null || high === null) return ''
  if (numericValue < low) return 'BAS'
  if (numericValue > high) return 'HAUT'
  return 'NORMAL'
}

function knownAnalyte(label: string): { code: string; name: string } | null {
  for (const analyte of KNOWN_ANALYTES) {
    if (analyte.label.test(label)) return { code: analyte.code, name: analyte.name }
  }
  return null
}

const QUALITATIVE = /(n[ée]gatif|positif|pr[ée]sent|absent|non d[ée]tectable|d[ée]tect[ée]|ind[ée]termin[ée])/i
const UNIT = /(g\/l|mg\/dl|mg\/l|µg\/l|ug\/l|mmol\/l|µmol\/l|umol\/l|ui\/l|u\/l|mui\/ml|mui\/l|ng\/ml|pg\/ml|10\^?\d+\/µl|10\^?\d+\/ul|\/mm3|\/mm³|fl|pg|%|g\/dl|meq\/l|mmhg|secondes?|sec|s)$/i

/**
 * Transforme le texte brut en lignes de résultat plausibles.
 * La fonction reste volontairement conservatrice : en cas de doute, elle
 * ignore la ligne plutôt que d'inventer une valeur médicale.
 */
export function parseLabResults(rawText: string): OcrResultLine[] {
  const lines = rawText.split(/\r?\n/)
  const results: OcrResultLine[] = []
  const seen = new Set<string>()

  for (const rawLine of lines) {
    const line = cleanLine(rawLine)
    if (line.length < 4 || line.length > 140) continue
    if (/^(patient|nom|date|n[ée] le|age|âge|sexe|prescripteur|laboratoire|adresse|t[ée]l[ée]phone|bon de|examen|r[ée]sultat|conclusion|commentaire|valeur|unit[ée]|r[ée]f[ée]rence|norme)/i.test(line)) {
      continue
    }

    const qualitative = line.match(
      new RegExp(`^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'’()/%.,+\\- ]{1,70}?)\\s*[:;]?\\s*(${QUALITATIVE.source})\\b`, 'i'),
    )
    if (qualitative) {
      const label = qualitative[1].trim().replace(/[:;]$/, '')
      const value = qualitative[2].trim()
      if (label.length >= 3 && !seen.has(label.toLowerCase())) {
        const known = knownAnalyte(label)
        seen.add(label.toLowerCase())
        results.push({
          code: known?.code ?? '',
          libelle: known?.name ?? label,
          valeur: value.charAt(0).toUpperCase() + value.slice(1),
          unite: '',
          reference: '',
          interpretation: /n[ée]gatif|absent|non d[ée]tectable/i.test(value) ? 'NORMAL' : 'ANORMAL',
        })
      }
      continue
    }

    const numeric = line.match(
      /^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'’()/%.,+\- ]{1,70}?)\s*[:;]?\s*([<>]?\s*\d+(?:[.,]\d+)?)\s*([A-Za-zµμ%^][A-Za-z0-9µμ^%./\-]{0,18})?\s*(?:\(?\s*(\d+(?:[.,]\d+)?\s*[-\u2013]\s*\d+(?:[.,]\d+)?)\s*\)?)?\s*$/,
    )
    if (!numeric) continue

    const label = numeric[1].trim().replace(/[:;]$/, '')
    if (label.length < 3) continue
    // Une date ou un horaire n'est pas un résultat.
    if (/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/.test(label)) continue
    if (/\b\d{1,2}\s*[:h]\s*\d{2}\b/.test(label)) continue

    const key = label.toLowerCase()
    if (seen.has(key)) continue

    let unit = numeric[3]?.trim() ?? ''
    let reference = numeric[4]?.trim() ?? ''
    const value = numeric[2].replace(/\s/g, '')

    // Parfois l'unité et la référence sont collées : « 12,5 g/dL 12-16 ».
    if (!unit && reference) {
      const withUnit = reference.match(/^([A-Za-zµμ%][A-Za-z0-9µμ^%./\-]{0,18})\s+(.+)$/)
      if (withUnit) {
        unit = withUnit[1]
        reference = withUnit[2]
      }
    }
    if (unit && !UNIT.test(unit)) {
      reference = `${unit} ${reference}`.trim()
      unit = ''
    }

    const known = knownAnalyte(label)
    seen.add(key)
    results.push({
      code: known?.code ?? '',
      libelle: known?.name ?? label,
      valeur: value,
      unite: unit,
      reference: reference.replace(/\s*[-\u2013]\s*/, ' - '),
      interpretation: interpretationFor(value, reference),
    })

    if (results.length >= 60) break
  }

  return results
}

let workerPromise: Promise<any> | null = null
let progressHandler: ProgressHandler | null = null

async function getOcrWorker(): Promise<any> {
  if (workerPromise) return workerPromise

  workerPromise = (async () => {
    const { createWorker, PSM } = await import('tesseract.js')
    const worker = await createWorker('fra+eng', 1, {
      workerPath: '/vendor/tesseract-worker.min.js',
      langPath: 'https://tessdata.projectnaptha.com/4.0.0',
      logger: (message: { status?: string; progress?: number }) => {
        if (!progressHandler) return
        if (message.status === 'recognizing text') {
          progressHandler('ocr.recognizing', 0.35 + Math.min(0.6, (message.progress ?? 0) * 0.6))
        } else if (message.status === 'loading language traineddata') {
          progressHandler('ocr.language', 0.1 + Math.min(0.2, (message.progress ?? 0) * 0.2))
        } else if (message.status === 'initializing api') {
          progressHandler('ocr.initializing', 0.3)
        }
      },
    })
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
    })
    return worker
  })()

  try {
    return await workerPromise
  } catch (error) {
    workerPromise = null
    throw error
  }
}

async function imageToCanvas(source: Blob | HTMLCanvasElement | ImageBitmap, maxSide = 2200): Promise<HTMLCanvasElement> {
  let width = 0
  let height = 0
  let drawable: CanvasImageSource

  if (source instanceof HTMLCanvasElement) {
    width = source.width
    height = source.height
    drawable = source
  } else {
    const bitmap = source instanceof ImageBitmap ? source : await createImageBitmap(source)
    width = bitmap.width
    height = bitmap.height
    drawable = bitmap
  }

  const scale = Math.min(2.4, Math.max(1, maxSide / Math.max(width, height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas indisponible')

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(drawable, 0, 0, canvas.width, canvas.height)

  if (!(source instanceof HTMLCanvasElement) && 'close' in drawable && typeof drawable.close === 'function') {
    drawable.close()
  }

  // Niveaux de gris + contraste doux : les tampons et les traits fins des
  // bulletins scannés ressortent sans brûler les zones claires.
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = image.data
  for (let i = 0; i < data.length; i += 4) {
    const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
    const contrasted = Math.max(0, Math.min(255, (gray - 128) * 1.18 + 128))
    data[i] = contrasted
    data[i + 1] = contrasted
    data[i + 2] = contrasted
  }
  ctx.putImageData(image, 0, 0)

  return canvas
}

async function ocrCanvas(canvas: HTMLCanvasElement): Promise<{ text: string; confidence: number }> {
  const worker = await getOcrWorker()
  const result = await worker.recognize(canvas)
  return {
    text: String(result?.data?.text ?? ''),
    confidence: Number(result?.data?.confidence ?? 0),
  }
}

async function extractPdf(file: File, onProgress?: ProgressHandler): Promise<OcrOutcome> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs'

  const bytes = new Uint8Array(await file.arrayBuffer())
  const documentProxy = await pdfjs.getDocument({ data: bytes }).promise
  const pageCount = Math.min(documentProxy.numPages, 10)
  const textParts: string[] = []
  const ocrParts: string[] = []
  let confidenceTotal = 0
  let ocrPages = 0

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    onProgress?.('ocr.readingPage', 0.04 + (pageNumber - 1) / pageCount * 0.25)
    const page = await documentProxy.getPage(pageNumber)
    const content = await page.getTextContent()
    const pageText = content.items
      .map((item: any) => (typeof item.str === 'string' ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
      .join('')
      .replace(/[ \t]+/g, ' ')
      .trim()

    if (pageText.replace(/\s/g, '').length >= 40) {
      textParts.push(pageText)
      continue
    }

    // Page scannée : rendu haute résolution puis OCR.
    const viewport = page.getViewport({ scale: 2 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) continue
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport, canvas } as any).promise
    const prepared = await imageToCanvas(canvas)
    const ocr = await ocrCanvas(prepared)
    if (ocr.text.trim()) {
      ocrParts.push(ocr.text)
      confidenceTotal += ocr.confidence
      ocrPages++
    }
  }

  await documentProxy.loadingTask.destroy()

  const text = [textParts.join('\n\n'), ocrParts.join('\n\n')].filter(Boolean).join('\n\n').trim()
  return {
    text,
    confidence: ocrPages > 0 ? confidenceTotal / ocrPages : 100,
    pages: pageCount,
    usedOcr: ocrPages > 0,
    engine: ocrPages > 0 ? 'tesseract' : 'pdf-text',
  }
}

/**
 * Extrait le texte d'un bulletin image ou PDF.
 */
export async function extractLabDocument(file: File, onProgress?: ProgressHandler): Promise<OcrOutcome> {
  progressHandler = onProgress ?? null
  try {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
    if (isPdf) {
      onProgress?.('ocr.openingPdf', 0.02)
      return await extractPdf(file, onProgress)
    }

    onProgress?.('ocr.preparing', 0.08)
    const prepared = await imageToCanvas(file)
    onProgress?.('ocr.starting', 0.25)
    const ocr = await ocrCanvas(prepared)
    return {
      text: ocr.text.trim(),
      confidence: ocr.confidence,
      pages: 1,
      usedOcr: true,
      engine: 'tesseract',
    }
  } finally {
    progressHandler = null
  }
}

/** Libère le worker OCR (à appeler en quittant l'écran). */
export async function terminateLabOcr(): Promise<void> {
  if (!workerPromise) return
  const current = workerPromise
  workerPromise = null
  try {
    const worker = await current
    await worker.terminate()
  } catch {
    // Le worker est déjà arrêté.
  }
}
