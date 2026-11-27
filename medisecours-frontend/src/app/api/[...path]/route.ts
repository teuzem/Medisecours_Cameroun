import { NextResponse } from 'next/server'

/**
 * Proxy API runtime vers le backend Symfony.
 *
 * Remplace le rewrite statique figé au build (`next.config.mjs`) : l'URL du
 * backend est résolue À CHAQUE REQUÊTE depuis `API_BASE_URL` (ou
 * `NEXT_PUBLIC_API_BASE_URL`), donc un conteneur construit sans la variable
 * fonctionne dès qu'elle est fournie au runtime (Coolify, Docker, VPS).
 *
 * - Transmet méthode, query, corps (JSON / multipart / binaire) et les
 *   en-têtes utiles (content-type, accept-language, authorization, cookie).
 * - Renvoie statut, corps et cookies (`set-cookie`) du backend tels quels.
 * - Backend injoignable → 502 `backend_unreachable` (jamais de page HTML),
 *   pour que le frontend affiche un diagnostic précis au lieu d'un toast
 *   générique.
 */
function backendBase(): string {
  return (
    process.env.API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    'http://127.0.0.1:8000'
  ).replace(/\/$/, '')
}

const FORWARDED_REQUEST_HEADERS = [
  'content-type',
  'accept',
  'accept-language',
  'authorization',
  'cookie',
  // L'User-Agent sert à l'affichage du nom d'appareil, jamais à la décision
  // de confiance (le serveur exige désormais un secret HttpOnly).
  'user-agent',
  'x-device-signal', // signal local de l'appareil (détection avancée des sessions)
] as const

/**
 * Ne jamais relayer les en-têtes `X-Forwarded-*` fournis par le client :
 * ils sont spoofables et contourneraient les limiteurs et la détection
 * d'appareils du backend. On ne prend en compte que les en-têtes posés par
 * la plateforme d'hébergement (Vercel/Netlify), quand ils existent.
 */
function trustedClientIp(request: Request): string | null {
  const netlify = request.headers.get('x-nf-client-connection-ip')
  const vercel = request.headers.get('x-vercel-forwarded-for')
  const candidate = netlify || vercel
  return candidate && /^[0-9a-fA-F:.]{3,45}$/.test(candidate.split(',')[0].trim())
    ? candidate.split(',')[0].trim()
    : null
}

function trustedHost(request: Request): string | null {
  const explicit = process.env.PUBLIC_SITE_HOST || process.env.NEXT_PUBLIC_SITE_HOST
  if (explicit) return explicit
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  if (siteUrl) {
    try { return new URL(siteUrl).host } catch { /* valeur invalide : ignore */ }
  }
  return process.env.NODE_ENV === 'development' ? new URL(request.url).host : null
}

async function proxy(request: Request, params: Promise<{ path: string[] }>) {
  const { path } = await params
  const incoming = new URL(request.url)
  const target = `${backendBase()}/api/${path.map((segment) => encodeURIComponent(segment)).join('/')}${incoming.search}`

  const headers = new Headers()
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  // Adresse client issue uniquement d'un en-tête posé par l'hébergeur.
  const clientIp = trustedClientIp(request)
  if (clientIp) headers.set('x-forwarded-for', clientIp)

  // Le backend génère des URLs absolues (emails, redirections) : il doit
  // connaître l'hôte public, jamais le `Host` forgé par le client.
  const host = trustedHost(request)
  if (host) headers.set('x-forwarded-host', host)
  headers.set('x-forwarded-proto', process.env.NODE_ENV === 'development' ? incoming.protocol.replace(':', '') : 'https')

  const init: RequestInit = { method: request.method, headers }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.arrayBuffer()
    // `fetch` exige duplex pour un corps streamé/arrayBuffer en Node 22.
    ;(init as RequestInit & { duplex: 'half' }).duplex = 'half'
  }

  let upstream: Response
  try {
    upstream = await fetch(target, init)
  } catch (cause) {
    // Le détail reste côté serveur (journaux de la plateforme) : ne jamais
    // exposer un message système interne au navigateur.
    console.error('[api-proxy] backend unreachable', cause)
    return NextResponse.json(
      { error: 'backend_unreachable' },
      { status: 502 },
    )
  }

  // 204/205/304 n'ont pas de corps par definition : transmettre un
  // ArrayBuffer vide a NextResponse ferait echouer la reponse cote proxy.
  const hasBody = upstream.status !== 204 && upstream.status !== 205 && upstream.status !== 304
  const body = hasBody ? await upstream.arrayBuffer() : null
  const response = new NextResponse(body, { status: upstream.status })
  const contentType = upstream.headers.get('content-type')
  if (contentType) response.headers.set('content-type', contentType)
  const cookies =
    typeof (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie === 'function'
      ? (upstream.headers as Headers & { getSetCookie: () => string[] }).getSetCookie()
      : []
  for (const cookie of cookies) response.headers.append('set-cookie', cookie)
  return response
}

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context.params)
}

export async function POST(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context.params)
}

export async function PUT(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context.params)
}

export async function PATCH(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context.params)
}

export async function DELETE(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context.params)
}

export async function OPTIONS(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context.params)
}
