import { NextRequest, NextResponse } from 'next/server'

/**
 * Banque GIF de la messagerie, relayée côté serveur :
 * 1) Giphy (clé GIPHY_API_KEY lue dans l’environnement du serveur,
 *    jamais exposée au navigateur) — recherche et tendances ;
 * 2) repli automatique sur Wikimedia Commons si Giphy est inaccessible,
 *    sans clé, ou épuisé (quota) : la grille ne tombe jamais.
 */

export const dynamic = 'force-dynamic'

type GifOut = { url: string; label: string; source: 'giphy' | 'commons'; id?: string }

const cache = new Map<string, { at: number; data: GifOut[] }>()
const CACHE_TTL_MS = 10 * 60 * 1000

function giphyKey(): string | null {
  return process.env.GIPHY_API_KEY || process.env.NEXT_PUBLIC_GIPHY_API_KEY || null
}

async function fetchJson(url: string, timeoutMs = 12000): Promise<any | null> {
  const backoffs = [600, 1500, 3000]
  for (let attempt = 0; attempt <= backoffs.length; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json', 'user-agent': 'MediSecoursPlus/1.0 (+https://medisecours.batirlepays.com; messaging-gif-proxy)' } })
      if (r.ok) return await r.json().catch(() => null)
      if (r.status !== 429 && r.status < 500) return null
    } catch {
      // nouvelle tentative ci-dessous (limites transitoires des fournisseurs)
    }
    if (attempt < backoffs.length) await new Promise((resolve) => setTimeout(resolve, backoffs[attempt]))
  }
  return null
}

async function giphySearch(q: string, limit: number): Promise<GifOut[] | null> {
  const key = giphyKey()
  if (!key) return null
  const base = q.trim()
    ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(key)}&q=${encodeURIComponent(q.trim())}&limit=${limit}&rating=g&lang=fr`
    : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(key)}&limit=${limit}&rating=g`
  const j = await fetchJson(base)
  const data: any[] = Array.isArray(j?.data) ? j.data : []
  const items: GifOut[] = data
    .map((g): GifOut | null => {
      const url = g?.images?.downsized?.url || g?.images?.fixed_height?.url || g?.images?.original?.url
      if (!url || typeof url !== 'string') return null
      const label = typeof g?.title === 'string' && g.title.trim() ? g.title.trim() : q
      return { url, label, source: 'giphy' as const, id: typeof g?.id === 'string' ? g.id : undefined }
    })
    .filter((x): x is GifOut => x !== null)
  return items.length > 0 ? items : null
}

/** Stickers Giphy (endpoints dédiés /v1/stickers/*) : le vrai catalogue WhatsApp. */
async function giphyStickers(q: string, limit: number): Promise<GifOut[] | null> {
  const key = giphyKey()
  if (!key) return null
  const base = q.trim()
    ? `https://api.giphy.com/v1/stickers/search?api_key=${encodeURIComponent(key)}&q=${encodeURIComponent(q.trim())}&limit=${limit}&rating=g&lang=fr`
    : `https://api.giphy.com/v1/stickers/trending?api_key=${encodeURIComponent(key)}&limit=${limit}&rating=g`
  const j = await fetchJson(base)
  const data: any[] = Array.isArray(j?.data) ? j.data : []
  const items: GifOut[] = data
    .map((g): GifOut | null => {
      const url = g?.images?.fixed_height?.url || g?.images?.downsized?.url || g?.images?.original?.url
      if (!url || typeof url !== 'string') return null
      const label = typeof g?.title === 'string' && g.title.trim() ? g.title.trim() : q
      return { url, label, source: 'giphy', id: typeof g?.id === 'string' ? g.id : undefined }
    })
    .filter((x): x is GifOut => x !== null)
  return items.length > 0 ? items : null
}

async function commonsSearch(q: string, limit: number): Promise<GifOut[]> {
  const first = await commonsSearchTerm(q.trim() || 'funny animation gif', limit)
  if (first.length > 0) return first
  return commonsSearchTerm('animation gif', limit)
}

async function commonsSearchTerm(term: string, limit: number): Promise<GifOut[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: `${term} filetype:bitmap gif`,
    gsrnamespace: '6',
    gsrlimit: String(Math.min(limit * 2, 40)),
    prop: 'imageinfo',
    iiprop: 'url|size',
    iiurlwidth: '320',
  })
  const j = await fetchJson(`https://commons.wikimedia.org/w/api.php?${params}`, 15000)
  const pages: any[] = Object.values(j?.query?.pages ?? {})
  const out: GifOut[] = []
  for (const p of pages) {
    if (out.length >= limit) break
    const ii = p?.imageinfo?.[0]
    const cleanUrl = typeof ii?.thumburl === 'string' ? ii.thumburl.split('?')[0] : null
    if (!cleanUrl || !/\.(gif|webp)$/i.test(cleanUrl)) continue
    if ((ii.width ?? 0) < 300) continue
    const title = typeof p?.title === 'string'
      ? p.title.replace(/^File:/, '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
      : term
    out.push({ url: cleanUrl, label: title || term, source: 'commons' })
  }
  return out
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q') ?? ''
  const type = request.nextUrl.searchParams.get('type') === 'stickers' ? 'stickers' : 'gifs'
  const limitRaw = Number(request.nextUrl.searchParams.get('limit') ?? '30')
  const limit = Number.isFinite(limitRaw) ? Math.min(50, Math.max(1, Math.floor(limitRaw))) : 30
  const cacheKey = `${type}|${q.trim().toLowerCase()}|${limit}`
  const hit = cache.get(cacheKey)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return NextResponse.json({ items: hit.data, source: hit.data[0]?.source ?? 'cache' }, { headers: { 'cache-control': 'public, s-maxage=600, stale-while-revalidate=1800' } })
  }

  let fromGiphy: GifOut[] | null = null
  if (type === 'stickers') {
    fromGiphy = await giphyStickers(q, limit)
    if (!fromGiphy) fromGiphy = await giphySearch(q, limit).catch(() => null)
  } else {
    fromGiphy = await giphySearch(q, limit)
  }
  if (fromGiphy) {
    cache.set(cacheKey, { at: Date.now(), data: fromGiphy })
    return NextResponse.json({ items: fromGiphy, source: 'giphy' }, { headers: { 'cache-control': 'public, s-maxage=600, stale-while-revalidate=1800' } })
  }

  const fromCommons = await commonsSearch(q, limit)
  // Jamais de mise en cache d’un résultat vide : un échec transitoire
  // (quota, réseau) ne doit pas empoisonner la banque pendant le TTL.
  if (fromCommons.length > 0) cache.set(cacheKey, { at: Date.now(), data: fromCommons })
  if (fromCommons.length === 0) {
    // Indisponibilité totale des deux fournisseurs : le client bascule
    // sur sa banque locale intégrée (jamais d’écran vide).
    return NextResponse.json({ items: [], source: 'none' }, { status: 503 })
  }
  return NextResponse.json(
    { items: fromCommons, source: 'commons' },
    { headers: { 'cache-control': 'public, s-maxage=300, stale-while-revalidate=900' } },
  )
}

/** Téléverse un sticker créé dans l’application vers Giphy (bibliothèque partagée). */
export async function POST(request: NextRequest) {
  const key = giphyKey()
  if (!key) return NextResponse.json({ error: 'giphy_not_configured' }, { status: 503 })
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ error: 'invalid_form' }, { status: 400 })
  }
  const file = form.get('file')
  if (!(file instanceof Blob)) return NextResponse.json({ error: 'file_required' }, { status: 400 })
  const tags = typeof form.get('tags') === 'string' ? String(form.get('tags')) : 'medisecours, sticker'

  const upstream = new FormData()
  upstream.append('api_key', key)
  upstream.append('file', file, 'sticker.png')
  upstream.append('tags', tags)
  try {
    const r = await fetch('https://upload.giphy.com/v1/gifs', { method: 'POST', body: upstream, signal: AbortSignal.timeout(60000) })
    const j = await r.json().catch(() => null)
    const id = j?.data?.id
    if (!r.ok || typeof id !== 'string') return NextResponse.json({ error: 'giphy_upload_failed' }, { status: 502 })
    return NextResponse.json({ id, url: `https://i.giphy.com/media/${id}/giphy.gif` })
  } catch {
    return NextResponse.json({ error: 'giphy_unreachable' }, { status: 502 })
  }
}
