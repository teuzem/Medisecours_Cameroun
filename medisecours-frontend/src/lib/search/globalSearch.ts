/**
 * Recherche globale de la plateforme - couche données.
 *
 * Source principale : `GET /api/public/global-search` (agrégat côté serveur,
 * une seule requête, tolérance aux pannes par section).
 *
 * Repli automatique : si la route n'est pas encore déployée (404) ou si le
 * réseau échoue, chaque section est interrogée individuellement en parallèle
 * contre les endpoints publics existants. La section maladies - sans endpoint
 * public de recherche - est alors simplement omise : jamais d'erreur visible.
 */
import api from '@/api/axios'
import { imgUrl } from '@/lib/config'

export type SearchGroupKey =
  | 'medecins'
  | 'personnels'
  | 'etablissements'
  | 'maladies'
  | 'premiersSoins'
  | 'categories'
  | 'pages'

export interface SearchResultItem {
  id: string
  /** Texte brut - ou clé i18n si titleKey est défini. */
  title: string
  /** Clé i18n du titre (pages statiques de la plateforme). */
  titleKey?: string
  subtitle?: string
  /** Étiquette courte affichée à droite (ex. urgence 24 h, note). */
  badge?: string
  /** Style du badge : danger pour les alertes vitales. */
  badgeTone?: 'default' | 'danger' | 'mint'
  /** Note moyenne (établissements / personnels) pour affichage éventuel. */
  noteMoyenne?: number
  totalAvis?: number
  photoProfil?: string | null
  url: string
}

export interface SearchGroup {
  key: SearchGroupKey
  results: SearchResultItem[]
}

export interface GlobalSearchResponse {
  query: string
  tookMs: number | null
  groups: SearchGroup[]
}

/** Ordre d'affichage fixe des sections. */
export const GROUP_ORDER: SearchGroupKey[] = [
  'medecins',
  'personnels',
  'etablissements',
  'maladies',
  'premiersSoins',
  'categories',
  'pages',
]

export const MIN_QUERY_LENGTH = 2
export const MAX_QUERY_LENGTH = 100

/* ------------------------------------------------------------------ */
/* Normalisation                                                       */
/* ------------------------------------------------------------------ */

/** minuscules + retrait des diacritiques (et ligatures courantes). */
export function foldSearchText(text: string): string {
  return text
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export function normalizeQuery(q: string): string {
  return foldSearchText(q.trim().replace(/\s+/g, ' ')).slice(0, MAX_QUERY_LENGTH)
}

/* ------------------------------------------------------------------ */
/* Pages statiques de la plateforme (correspondance locale, sans réseau) */
/* ------------------------------------------------------------------ */

interface StaticPage {
  id: string
  titleKey: string
  url: string
  keywords: { fr: string[]; en: string[] }
}

export const STATIC_PAGES: StaticPage[] = [
  { id: 'page-home', titleKey: 'visitor.search.pageHome', url: '/', keywords: { fr: ['accueil', 'home', 'demarrage'], en: ['home', 'start', 'landing'] } },
  { id: 'page-first-aid', titleKey: 'visitor.nav.firstAid', url: '/premiers-soins', keywords: { fr: ['premiers secours', 'premiers soins', 'gestes', 'protocole', 'brulure', 'saignement', 'etouffement', 'convulsion'], en: ['first aid', 'protocol', 'burn', 'bleeding', 'choking', 'seizure'] } },
  { id: 'page-diseases', titleKey: 'visitor.nav.orientation', url: '/maladies', keywords: { fr: ['maladies', 'symptomes', 'orientation', 'maladie', 'affection'], en: ['diseases', 'symptoms', 'condition', 'illness'] } },
  { id: 'page-categories', titleKey: 'visitor.breadcrumb.categories', url: '/categories', keywords: { fr: ['categories', 'dossiers', 'thematiques'], en: ['categories', 'topics'] } },
  { id: 'page-doctors', titleKey: 'visitor.nav.doctors', url: '/medecins', keywords: { fr: ['medecins', 'docteurs', 'specialite', 'annuaire'], en: ['doctors', 'physicians', 'directory'] } },
  { id: 'page-personnels', titleKey: 'visitor.nav.professionnels', url: '/personnels', keywords: { fr: ['personnels de sante', 'professionnels', 'infirmiers', 'sages femmes', 'pharmaciens', 'aides soignants'], en: ['health workers', 'nurses', 'midwives', 'pharmacists'] } },
  { id: 'page-centres', titleKey: 'visitor.nav.centres', url: '/centres', keywords: { fr: ['centres de sante', 'hopital', 'csi', 'clinique', 'pharmacie', 'cma', 'de garde'], en: ['health centres', 'hospital', 'clinic', 'pharmacy'] } },
  { id: 'page-carte', titleKey: 'visitor.nav.carte', url: '/carte', keywords: { fr: ['carte', 'carte sante', 'geographie', 'autour de moi', 'carte interactive'], en: ['map', 'health map', 'near me', 'interactive map'] } },
  { id: 'page-sos', titleKey: 'visitor.footer.sosItem', url: '/sos', keywords: { fr: ['sos', 'urgence', 'appel', 'alerte', 'urgences'], en: ['sos', 'emergency', 'alert'] } },
  { id: 'page-guide', titleKey: 'visitor.footer.guide', url: '/guide-utilisation', keywords: { fr: ['guide', 'aide', 'utilisation', 'comment'], en: ['guide', 'help', 'how to'] } },
  { id: 'page-faq', titleKey: 'visitor.search.pageFaq', url: '/faq', keywords: { fr: ['faq', 'questions', 'reponses'], en: ['faq', 'questions', 'answers'] } },
  { id: 'page-contact', titleKey: 'visitor.search.pageContact', url: '/contact', keywords: { fr: ['contact', 'support', 'aide', 'email'], en: ['contact', 'support', 'help', 'email'] } },
  { id: 'page-about', titleKey: 'visitor.search.pageAbout', url: '/a-propos', keywords: { fr: ['a propos', 'apropos', 'qui sommes', 'medisecours'], en: ['about', 'about us'] } },
  { id: 'page-register', titleKey: 'visitor.footer.createFreeAccount', url: '/register', keywords: { fr: ['inscription', 'creer un compte', 'compte'], en: ['sign up', 'register', 'create account'] } },
  { id: 'page-login', titleKey: 'visitor.nav.login', url: '/login', keywords: { fr: ['connexion', 'se connecter', 'login'], en: ['login', 'sign in'] } },
]

function matchStaticPages(foldedQuery: string, limit = 4): StaticPage[] {
  if (foldedQuery.length < MIN_QUERY_LENGTH) return []

  const scored: { page: StaticPage; score: number }[] = []
  for (const page of STATIC_PAGES) {
    const haystacks = [...page.keywords.fr, ...page.keywords.en].map(foldSearchText)
    let score = 0
    for (const hay of haystacks) {
      if (hay.startsWith(foldedQuery)) score = Math.max(score, 3)
      else if (hay.includes(foldedQuery)) score = Math.max(score, 2)
      else if (foldedQuery.includes(hay) && hay.length >= 3) score = Math.max(score, 1)
    }
    if (score > 0) scored.push({ page, score })
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.page)
}

/* ------------------------------------------------------------------ */
/* Normalisation des réponses                                          */
/* ------------------------------------------------------------------ */

const hydraMember = (data: any): any[] => {
  if (!data) return []
  if (Array.isArray(data)) return data
  const member = data['hydra:member'] ?? data.member ?? data.items
  return Array.isArray(member) ? member : []
}

const asText = (v: unknown): string | undefined =>
  v === null || v === undefined ? undefined : String(v)

function mapMedecin(m: any): SearchResultItem {
  const fullName = [m.prenom, m.nom].filter(Boolean).join(' ').trim()
  return {
    id: String(m.id),
    title: fullName || (m.nom ?? 'Médecin'),
    subtitle: m.specialite || undefined,
    photoProfil: imgUrl(m.photoProfil ?? null),
    url: m.url ?? `/medecins/${m.id}`,
  }
}

function mapPersonnel(p: any): SearchResultItem {
  const fullName = [p.prenom, p.nom].filter(Boolean).join(' ').trim()
  const note = Number(p.noteMoyenne ?? 0)
  return {
    id: String(p.id),
    title: fullName || (p.nom ?? 'Professionnel de santé'),
    subtitle: [p.fonction, p.etablissement?.nom].filter(Boolean).join(' · ') || undefined,
    noteMoyenne: Number.isFinite(note) ? note : undefined,
    totalAvis: Number(p.totalAvis ?? 0) || undefined,
    photoProfil: imgUrl(p.photoProfil ?? null),
    url: p.url ?? `/personnels/${p.id}`,
  }
}

function mapEtablissement(c: any): SearchResultItem {
  const note = Number(c.noteMoyenne ?? 0)
  return {
    id: String(c.id),
    title: c.nom ?? 'Établissement',
    subtitle: [c.quartier, c.ville].filter(Boolean).join(', ') || asText(c.ville),
    badge: c.urgences24h ? '24/7' : undefined,
    badgeTone: c.urgences24h ? 'danger' : 'default',
    noteMoyenne: Number.isFinite(note) ? note : undefined,
    totalAvis: Number(c.totalAvis ?? 0) || undefined,
    url: c.url ?? `/etablissements/${c.id}`,
  }
}

function mapMaladie(m: any): SearchResultItem {
  return {
    id: String(m.id),
    title: m.nom ?? 'Maladie',
    subtitle: m.categorie?.nom ?? undefined,
    badge: m.urgence ? 'URGENCE' : undefined,
    badgeTone: m.urgence ? 'danger' : 'default',
    url: m.url ?? `/maladies/${m.id}`,
  }
}

function mapProtocole(p: any): SearchResultItem {
  return {
    id: String(p.slug),
    title: p.titre ?? 'Protocole',
    subtitle: undefined,
    badge: p.niveauUrgence === 'CRITIQUE' || p.niveauUrgence === 'URGENT' ? 'URGENT' : undefined,
    badgeTone: 'danger',
    url: p.url ?? `/premiers-soins/${p.slug}`,
  }
}

function mapCategorie(c: any): SearchResultItem {
  return {
    id: String(c.id),
    title: c.nom ?? 'Catégorie',
    url: c.url ?? `/categories/${c.id}`,
  }
}

const MAPPERS = {
  medecins: mapMedecin,
  personnels: mapPersonnel,
  etablissements: mapEtablissement,
  maladies: mapMaladie,
  premiersSoins: mapProtocole,
  categories: mapCategorie,
} as const

function normalizeServerResponse(data: any): SearchGroup[] {
  const results = data?.results ?? {}
  return GROUP_ORDER.filter((key) => key !== 'pages').map((key) => ({
    key,
    results: (Array.isArray(results[key]) ? results[key] : []).map((item: any) =>
      (MAPPERS[key as keyof typeof MAPPERS] as (item: any) => SearchResultItem)(item),
    ),
  }))
}

function buildGroups(partial: Partial<Record<SearchGroupKey, SearchResultItem[]>>): SearchGroup[] {
  return GROUP_ORDER.map((key) => ({ key, results: partial[key] ?? [] }))
}

/* ------------------------------------------------------------------ */
/* Repli client-side (contre les endpoints publics existants)          */
/* ------------------------------------------------------------------ */

async function fallbackSection<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn()
  } catch {
    return fallback
  }
}

async function fallbackSearch(query: string, signal?: AbortSignal): Promise<SearchGroup[]> {
  const q = query.trim()
  const limit = 5

  const [medecins, personnels, etablissements, premiersSoins, categories] = await Promise.all([
    fallbackSection(async () => {
      const { data } = await api.get('/api/medecins-publics', { params: { q, limit }, signal })
      return hydraMember(data).slice(0, limit).map(mapMedecin)
    }, []),
    fallbackSection(async () => {
      const { data } = await api.get('/api/personnels-publics', { params: { q, limit }, signal })
      return hydraMember(data).slice(0, limit).map(mapPersonnel)
    }, []),
    fallbackSection(async () => {
      const { data } = await api.get('/api/carte/etablissements', { params: { q, limit }, signal })
      return hydraMember(data).slice(0, limit).map(mapEtablissement)
    }, []),
    fallbackSection(async () => {
      const { data } = await api.get('/api/public/first-aid-protocols/search', { params: { q }, signal })
      const items = Array.isArray(data?.results) ? data.results : []
      return items.slice(0, limit).map(mapProtocole)
    }, []),
    fallbackSection(async () => {
      const { data } = await api.get('/api/categories', { signal })
      const folded = normalizeQuery(q)
      return hydraMember(data)
        .filter((c: any) => {
          const nom = foldSearchText(String(c?.nom ?? ''))
          const nomEn = foldSearchText(String(c?.nomEn ?? ''))
          return nom.includes(folded) || nomEn.includes(folded)
        })
        .slice(0, 4)
        .map(mapCategorie)
    }, []),
  ])

  return buildGroups({
    medecins,
    personnels,
    etablissements,
    premiersSoins,
    categories,
    // maladies : aucun endpoint public de recherche - la section apparaîtra
    // dès que /api/public/global-search sera déployé.
    maladies: [],
  })
}

/* ------------------------------------------------------------------ */
/* Cache + entrée principale                                           */
/* ------------------------------------------------------------------ */

const CACHE_TTL_MS = 60_000
const cache = new Map<string, { at: number; groups: SearchGroup[] }>()

function cachedGroups(key: string): SearchGroup[] | null {
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    cache.delete(key)
    return null
  }
  return entry.groups
}

export async function searchGlobal(rawQuery: string, signal?: AbortSignal): Promise<GlobalSearchResponse> {
  const query = rawQuery.trim()
  const folded = normalizeQuery(query)

  if (folded.length < MIN_QUERY_LENGTH) {
    return { query, tookMs: 0, groups: buildGroups({}) }
  }

  const cacheKey = folded
  const hit = cachedGroups(cacheKey)
  if (hit) {
    return { query, tookMs: null, groups: hit }
  }

  let serverGroups: SearchGroup[] | null = null
  let tookMs: number | null = null

  try {
    const { data } = await api.get('/api/public/global-search', {
      params: { q: query },
      signal,
      timeout: 8000,
    })
    serverGroups = normalizeServerResponse(data)
    tookMs = typeof data?.tookMs === 'number' ? data.tookMs : null
  } catch {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
    serverGroups = await fallbackSearch(query, signal)
  }

  // Les pages statiques de la plateforme sont toujours matchées localement.
  const pageResults: SearchResultItem[] = matchStaticPages(folded, 4).map((page) => ({
    id: page.id,
    title: '',
    titleKey: page.titleKey,
    url: page.url,
  }))

  const groups = buildGroups({
    ...Object.fromEntries((serverGroups ?? []).map((g) => [g.key, g.results])),
    pages: pageResults,
  })

  cache.set(cacheKey, { at: Date.now(), groups })
  if (cache.size > 150) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }

  return { query, tookMs, groups }
}

/** Nombre total de résultats visibles. */
export function totalResults(groups: SearchGroup[]): number {
  return groups.reduce((sum, group) => sum + group.results.length, 0)
}
