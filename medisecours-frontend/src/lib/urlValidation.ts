export type UrlKind = 'website' | 'linkedin' | 'facebook' | 'instagram' | 'x' | 'tiktok' | 'youtube'

export type UrlCheck =
  | { state: 'empty' }
  | { state: 'invalid'; reason: 'format' | 'host' | 'path' | 'scheme' }
  | { state: 'valid'; url: string; handle: string }

const PLATFORMS: Record<Exclude<UrlKind, 'website'>, { hosts: string[]; base: string }> = {
  linkedin: { hosts: ['linkedin.com', 'www.linkedin.com'], base: 'https://www.linkedin.com/in/' },
  facebook: { hosts: ['facebook.com', 'www.facebook.com', 'fb.com', 'm.facebook.com'], base: 'https://www.facebook.com/' },
  instagram: { hosts: ['instagram.com', 'www.instagram.com'], base: 'https://www.instagram.com/' },
  x: { hosts: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'], base: 'https://x.com/' },
  tiktok: { hosts: ['tiktok.com', 'www.tiktok.com'], base: 'https://www.tiktok.com/@' },
  youtube: { hosts: ['youtube.com', 'www.youtube.com', 'm.youtube.com'], base: 'https://www.youtube.com/@' },
}

function withScheme(value: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`
}

function cleanHandle(value: string): string {
  return value.replace(/^@+/, '').replace(/\/+$/, '').trim()
}

/** Validation d'un site web ou d'un profil social, avec normalisation en URL sûre. */
export function checkUrl(raw: string, kind: UrlKind): UrlCheck {
  const value = raw.trim()
  if (!value) return { state: 'empty' }
  if (/\s/.test(value)) return { state: 'invalid', reason: 'format' }

  if (kind !== 'website' && (value.startsWith('@') || !value.includes('.') || !value.includes('/'))) {
    const handle = cleanHandle(value)
    if (!/^[A-Za-z0-9._-]{2,80}$/.test(handle)) return { state: 'invalid', reason: 'format' }
    const platform = PLATFORMS[kind]
    return { state: 'valid', url: `${platform.base}${handle}`, handle: `@${handle}` }
  }

  let parsed: URL
  try {
    parsed = new URL(withScheme(value))
  } catch {
    return { state: 'invalid', reason: 'format' }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { state: 'invalid', reason: 'scheme' }
  }
  if (parsed.username || parsed.password) return { state: 'invalid', reason: 'format' }

  if (kind === 'website') {
    const host = parsed.hostname.toLowerCase()
    if (host === 'localhost') return { state: 'invalid', reason: 'host' }
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(host)) {
      return { state: 'invalid', reason: 'host' }
    }
    return { state: 'valid', url: parsed.toString().replace(/\/$/, ''), handle: host.replace(/^www\./, '') }
  }

  const platform = PLATFORMS[kind]
  const host = parsed.hostname.toLowerCase()
  if (!platform.hosts.includes(host)) return { state: 'invalid', reason: 'host' }
  const path = decodeURIComponent(parsed.pathname).replace(/\/+$/, '')
  if (!path || path === '') return { state: 'invalid', reason: 'path' }
  const segments = path.split('/').filter(Boolean)
  if (segments.length === 0) return { state: 'invalid', reason: 'path' }

  return {
    state: 'valid',
    url: `https://${host.replace(/^www\./, '')}${path}`,
    handle: segments[segments.length - 1].startsWith('@') ? segments[segments.length - 1] : `@${segments[segments.length - 1]}`,
  }
}

export function normalizedUrl(raw: string, kind: UrlKind): string | null {
  const result = checkUrl(raw, kind)
  return result.state === 'valid' ? result.url : null
}
