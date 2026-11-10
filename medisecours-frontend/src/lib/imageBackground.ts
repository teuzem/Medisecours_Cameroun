/**
 * Détourage des logos et cachets d'établissement.
 *
 * Le principe reste volontairement simple à expliquer à un humain : on
 * regarde les bords de l'image pour comprendre la couleur du fond, on laisse
 * cette couleur s'écouler depuis les bords vers l'intérieur, puis on adoucit
 * la frontière pour éviter l'effet « pixels arrachés ». Aucun pixel du logo
 * n'est inventé : seuls les pixels de fond deviennent transparents.
 *
 * Trois améliorations par rapport au premier jet :
 *  - l'estimation du fond est robuste aux dégradés et aux coins colorés ;
 *  - le remplissage accepte une variation locale, ce qui détoure aussi les
 *    fonds photographiés (papier, table, ombre douce) ;
 *  - les bords sont affinés et détourés en transparence progressive, puis
 *    l'image est recadrée sur son contenu réel.
 */

export type RemoveBackgroundOptions = {
  /** Distance RGB maximale au fond estimé (0-255). */
  tolerance?: number
  /** Variation maximale entre deux pixels voisins pendant le remplissage. */
  localTolerance?: number
  /** Largeur ou hauteur maximale du PNG produit. */
  maxDimension?: number
  /** Marge ajoutée autour du logo recadré, en proportion de sa taille. */
  padding?: number
  /** Épaisseur de l'adoucissement des bords, en pixels. */
  feather?: number
  /** Recadre l'image sur son contenu visible. */
  trim?: boolean
  /** Format de sortie. PNG conserve la transparence partout. */
  format?: 'image/png' | 'image/webp'
  /** Qualité WebP (0-1), ignorée en PNG. */
  quality?: number
}

export type BackgroundRemovalResult = {
  dataUrl: string
  width: number
  height: number
  background: { r: number; g: number; b: number }
  /** Proportion de pixels devenus transparents (0-1). */
  removedRatio: number
  /** Boîte du contenu conservé, en pixels de l'image de sortie. */
  contentBounds: { left: number; top: number; right: number; bottom: number } | null
}

type Rgb = { r: number; g: number; b: number }

type LoadedImage = {
  source: CanvasImageSource
  width: number
  height: number
  dispose: () => void
}

const DEFAULT_TOLERANCE = 46
const DEFAULT_LOCAL_TOLERANCE = 22
const DEFAULT_MAX_DIMENSION = 1024
const MAX_INPUT_DIMENSION = 2400

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : Math.round(value)
}

function distance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

/**
 * Estime la couleur du fond à partir d'un anneau de pixels sur les bords.
 *
 * Les pixels sont regroupés par teinte grossière (pas de 16 niveaux). Le
 * groupe le plus représenté gagne, puis on prend la médiane de ses membres :
 * un coin sombre isolé ou un filigrane ne fausse donc pas la mesure.
 */
function estimateBackground(data: Uint8ClampedArray, width: number, height: number): Rgb {
  const buckets = new Map<number, number[]>()
  const ring = Math.max(1, Math.round(Math.min(width, height) * 0.02))

  const visit = (x: number, y: number) => {
    const offset = (y * width + x) * 4
    const a = data[offset + 3]
    if (a < 16) return
    const r = data[offset]
    const g = data[offset + 1]
    const b = data[offset + 2]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const list = buckets.get(key)
    if (list) {
      list.push(r, g, b)
    } else {
      buckets.set(key, [r, g, b])
    }
  }

  for (let x = 0; x < width; x++) {
    for (let d = 0; d < ring; d++) {
      visit(x, d)
      visit(x, height - 1 - d)
    }
  }
  for (let y = 0; y < height; y++) {
    for (let d = 0; d < ring; d++) {
      visit(d, y)
      visit(width - 1 - d, y)
    }
  }

  let best: number[] | null = null
  for (const values of buckets.values()) {
    if (!best || values.length > best.length) best = values
  }

  if (!best || best.length === 0) {
    return { r: 255, g: 255, b: 255 }
  }

  const channel = (index: number) => {
    const values: number[] = []
    for (let i = index; i < best!.length; i += 3) values.push(best![i])
    values.sort((a, b) => a - b)
    return values[Math.floor(values.length / 2)]
  }

  return { r: channel(0), g: channel(1), b: channel(2) }
}

/**
 * Remplissage par balayage, depuis les quatre bords.
 *
 * Un pixel devient transparent s'il ressemble au fond, ou s'il ressemble à un
 * pixel de fond déjà atteint. La seconde règle absorbe les dégradés et les
 * ombres douces sans manger les zones claires situées au centre du logo.
 */
function floodBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  background: Rgb,
  tolerance: number,
  localTolerance: number,
): Uint8Array {
  const visited = new Uint8Array(width * height)
  const remove = new Uint8Array(width * height)
  const stack: number[] = []

  const seed = (index: number) => {
    if (visited[index]) return
    visited[index] = 1
    const offset = index * 4
    if (data[offset + 3] === 0) {
      remove[index] = 1
      stack.push(index)
      return
    }
    if (distance(data[offset], data[offset + 1], data[offset + 2], background.r, background.g, background.b) <= tolerance) {
      remove[index] = 1
      stack.push(index)
    }
  }

  for (let x = 0; x < width; x++) {
    seed(x)
    seed((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    seed(y * width)
    seed(y * width + width - 1)
  }

  while (stack.length > 0) {
    const index = stack.pop()!
    const x = index % width
    const y = (index - x) / width
    const offset = index * 4
    const pr = data[offset]
    const pg = data[offset + 1]
    const pb = data[offset + 2]

    const visit = (nx: number, ny: number) => {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) return
      const next = ny * width + nx
      if (visited[next]) return
      visited[next] = 1
      const nextOffset = next * 4
      if (data[nextOffset + 3] === 0) {
        remove[next] = 1
        stack.push(next)
        return
      }
      const toBackground = distance(
        data[nextOffset],
        data[nextOffset + 1],
        data[nextOffset + 2],
        background.r,
        background.g,
        background.b,
      )
      const toNeighbour = distance(data[nextOffset], data[nextOffset + 1], data[nextOffset + 2], pr, pg, pb)
      if (toBackground <= tolerance || (toBackground <= tolerance * 1.65 && toNeighbour <= localTolerance)) {
        remove[next] = 1
        stack.push(next)
      }
    }

    visit(x + 1, y)
    visit(x - 1, y)
    visit(x, y + 1)
    visit(x, y - 1)
  }

  return remove
}

/**
 * Adoucit la frontière et retire la couleur de fond des pixels mixtes.
 *
 * Sans cette passe, un logo photographié garde un liseré blanc sur fond
 * sombre. Avec elle, les contours respirent et le logo se pose proprement
 * sur n'importe quelle surface, claire ou foncée.
 */
function featherEdges(
  data: Uint8ClampedArray,
  remove: Uint8Array,
  width: number,
  height: number,
  background: Rgb,
  tolerance: number,
  feather: number,
): void {
  if (feather <= 0) {
    for (let i = 0; i < remove.length; i++) {
      if (remove[i]) data[i * 4 + 3] = 0
    }
    return
  }

  const radius = Math.max(1, Math.round(feather))

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const offset = index * 4

      if (remove[index]) {
        data[offset + 3] = 0
        continue
      }

      let touchesBackground = false
      for (let dy = -radius; dy <= radius && !touchesBackground; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height) continue
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= width) continue
          if (remove[ny * width + nx]) {
            touchesBackground = true
            break
          }
        }
      }
      if (!touchesBackground) continue

      const r = data[offset]
      const g = data[offset + 1]
      const b = data[offset + 2]
      const dist = distance(r, g, b, background.r, background.g, background.b)
      const softness = tolerance * 1.35
      if (dist >= softness) continue

      const ratio = Math.max(0, (dist - tolerance * 0.45) / Math.max(1, softness - tolerance * 0.45))
      data[offset + 3] = clampByte(data[offset + 3] * Math.min(1, ratio))

      // Retire la composante de fond des pixels semi-transparents pour
      // éviter le halo blanc, sans toucher aux pixels totalement opaques.
      if (data[offset + 3] < 250) {
        const alpha = data[offset + 3] / 255
        data[offset] = clampByte((r - background.r * (1 - alpha)) / Math.max(0.25, alpha))
        data[offset + 1] = clampByte((g - background.g * (1 - alpha)) / Math.max(0.25, alpha))
        data[offset + 2] = clampByte((b - background.b * (1 - alpha)) / Math.max(0.25, alpha))
      }
    }
  }
}

function findContentBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): { left: number; top: number; right: number; bottom: number } | null {
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        if (y > bottom) bottom = y
      }
    }
  }

  return right < left ? null : { left, top, right, bottom }
}

async function loadImage(source: File | Blob | string): Promise<LoadedImage> {
  if (typeof source !== 'string' && 'createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(source)
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        dispose: () => bitmap.close(),
      }
    } catch {
      // Repli sur <img> pour les navigateurs qui refusent le format.
    }
  }

  const objectUrl = typeof source === 'string' ? null : URL.createObjectURL(source)
  const url = typeof source === 'string' ? source : objectUrl!
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.crossOrigin = 'anonymous'
      element.decoding = 'async'
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('Image illisible'))
      element.src = url
    })
    return {
      source: image,
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
      dispose: () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl)
      },
    }
  } catch (error) {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    throw error
  }
}

/**
 * Détoure une image et retourne un data URI transparent recadré.
 *
 * Le fichier d'origine n'est jamais modifié. L'appelant peut utiliser le
 * résultat comme aperçu, le téléverser, ou le conserver comme cachet.
 */
export async function analyzeImageBackground(
  source: File | Blob | string,
  options: RemoveBackgroundOptions = {},
): Promise<BackgroundRemovalResult> {
  const tolerance = options.tolerance ?? DEFAULT_TOLERANCE
  const localTolerance = options.localTolerance ?? DEFAULT_LOCAL_TOLERANCE
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION
  const feather = options.feather ?? 1.4
  const padding = options.padding ?? 0.04
  const shouldTrim = options.trim ?? true
  const format = options.format ?? 'image/png'
  const quality = options.quality ?? 0.92

  const loaded = await loadImage(source)
  try {
    const scale = Math.min(1, MAX_INPUT_DIMENSION / Math.max(loaded.width, loaded.height), maxDimension / Math.max(loaded.width, loaded.height))
    const width = Math.max(1, Math.round(loaded.width * scale))
    const height = Math.max(1, Math.round(loaded.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas non disponible')

    ctx.drawImage(loaded.source, 0, 0, width, height)

    const image = ctx.getImageData(0, 0, width, height)
    const data = image.data

    // Une image déjà transparente (PNG de logo, cachet détouré) ne doit pas
    // être retraitée : remplir un fond blanc puis le supprimer effacerait les
    // traits blancs du logo. On se contente alors de recadrer.
    let transparentPixels = 0
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 250) transparentPixels++
    }
    const alreadyTransparent = transparentPixels / (width * height) > 0.015

    const background = alreadyTransparent
      ? { r: 255, g: 255, b: 255 }
      : estimateBackground(data, width, height)
    const remove = alreadyTransparent
      ? new Uint8Array(width * height)
      : floodBackground(data, width, height, background, tolerance, localTolerance)

    let removed = 0
    for (let i = 0; i < remove.length; i++) {
      if (remove[i]) removed++
    }

    if (!alreadyTransparent) {
      featherEdges(data, remove, width, height, background, tolerance, feather)
    }

    const bounds = findContentBounds(data, width, height)
    if (!bounds) {
      ctx.putImageData(image, 0, 0)
      return {
        dataUrl: canvas.toDataURL(format, quality),
        width,
        height,
        background,
        removedRatio: 1,
        contentBounds: null,
      }
    }

    ctx.putImageData(image, 0, 0)

    if (!shouldTrim) {
      return {
        dataUrl: canvas.toDataURL(format, quality),
        width,
        height,
        background,
        removedRatio: removed / (width * height),
        contentBounds: bounds,
      }
    }

    const contentWidth = bounds.right - bounds.left + 1
    const contentHeight = bounds.bottom - bounds.top + 1
    const margin = Math.round(Math.max(contentWidth, contentHeight) * padding)
    const outWidth = contentWidth + margin * 2
    const outHeight = contentHeight + margin * 2

    const output = document.createElement('canvas')
    output.width = outWidth
    output.height = outHeight
    const outputCtx = output.getContext('2d')
    if (!outputCtx) throw new Error('Canvas non disponible')
    outputCtx.imageSmoothingEnabled = true
    outputCtx.imageSmoothingQuality = 'high'
    outputCtx.drawImage(
      canvas,
      bounds.left,
      bounds.top,
      contentWidth,
      contentHeight,
      margin,
      margin,
      contentWidth,
      contentHeight,
    )

    return {
      dataUrl: output.toDataURL(format, quality),
      width: outWidth,
      height: outHeight,
      background,
      removedRatio: removed / (width * height),
      contentBounds: {
        left: bounds.left - margin,
        top: bounds.top - margin,
        right: bounds.right + margin,
        bottom: bounds.bottom + margin,
      },
    }
  } finally {
    loaded.dispose()
  }
}

/**
 * Variante courte : renvoie directement le data URI détouré.
 */
export async function removeImageBackground(
  source: File | Blob | string,
  options: RemoveBackgroundOptions = {},
): Promise<string> {
  const result = await analyzeImageBackground(source, options)
  return result.dataUrl
}

/**
 * Petit cache mémoire partagé entre les composants d'une même page.
 * Il évite de retraiter le même logo à chaque montage de carte.
 */
const logoCache = new Map<string, Promise<string | null>>()

export function detouredLogo(
  url: string,
  options: RemoveBackgroundOptions = { tolerance: 40, maxDimension: 512, feather: 1, padding: 0.05 },
): Promise<string | null> {
  const key = `${url}|${JSON.stringify(options)}`
  const cached = logoCache.get(key)
  if (cached) return cached

  const task = removeImageBackground(url, options).catch(() => null)
  logoCache.set(key, task)
  if (logoCache.size > 120) {
    const oldest = logoCache.keys().next().value
    if (oldest) logoCache.delete(oldest)
  }
  return task
}
