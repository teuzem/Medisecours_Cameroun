import { NextResponse } from 'next/server'
import { destinationForUser } from './lib/auth-routing'

const PROTECTED_PREFIXES = ['/messages', '/profil', '/admin', '/medecin', '/patient', '/personnel', '/espace-etablissement']
const ADMIN_PREFIXES = ['/admin']
const MEDECIN_PREFIXES = ['/medecin']
const PERSONNEL_PREFIXES = ['/personnel']
const ETABLISSEMENT_PREFIXES = ['/espace-etablissement']

function decodeRoles(token: string) {
  try {
    const payload = token.split('.')[1]
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const data = JSON.parse(json)
    return data.roles || []
  } catch {
    return []
  }
}

export function proxy(request: any) {
  const { pathname } = request.nextUrl
  // La racine /personnel et les profils publics sont accessibles sans session,
  // de même que les pages d'authentification du personnel (AuthLayout).
  const isPublicPersonnelProfile = /^\/personnel\/[0-9a-fA-F-]{36}$/.test(pathname)
  const isPersonnelAuth = pathname === '/personnel/connexion' || pathname === '/personnel/inscription'
  if (pathname === '/personnel' || isPublicPersonnelProfile || isPersonnelAuth) return NextResponse.next()

  const isProtected = PROTECTED_PREFIXES.some((p) => pathname.startsWith(p))
  if (!isProtected) return NextResponse.next()

  const token = request.cookies.get('medisecours_access')?.value

  if (!token) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('from', pathname)
    return NextResponse.redirect(loginUrl)
  }

  const roles: string[] = decodeRoles(token)
  const required =
    ADMIN_PREFIXES.some((p) => pathname.startsWith(p)) ? 'ROLE_ADMIN'
    : MEDECIN_PREFIXES.some((p) => pathname.startsWith(p)) ? 'ROLE_MEDECIN'
    : PERSONNEL_PREFIXES.some((p) => pathname.startsWith(p)) ? 'ROLE_PERSONNEL'
    : ETABLISSEMENT_PREFIXES.some((p) => pathname.startsWith(p)) ? 'ROLE_ETABLISSEMENT'
    : null

  if (required && !roles.includes(required) && !(ETABLISSEMENT_PREFIXES.some((p) => pathname.startsWith(p)) && roles.includes('ROLE_ADMIN'))) {
    return NextResponse.redirect(new URL(destinationForUser({ roles }), request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/messages/:path*', '/profil/:path*', '/admin/:path*', '/medecin/:path*', '/patient/:path*', '/personnel/:path*', '/espace-etablissement/:path*'],
}
