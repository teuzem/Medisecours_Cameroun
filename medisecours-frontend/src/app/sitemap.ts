import type { MetadataRoute } from 'next'

const SITE_URL = 'https://medisecours.batirlepays.com'

/**
 * Plan du site - pages publiques uniquement. Les fiches dynamiques
 * (maladies/[id], premiers-soins/[slug], medecins/[id], établissements/[id])
 * sont découvertes via les pages thématiques et non listées ici.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date()
  const staticPaths: { path: string; changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly'; priority: number }[] = [
    { path: '/', changeFrequency: 'daily', priority: 1.0 },
    { path: '/premiers-soins', changeFrequency: 'weekly', priority: 0.9 },
    { path: '/maladies', changeFrequency: 'weekly', priority: 0.9 },
    { path: '/categories', changeFrequency: 'weekly', priority: 0.7 },
    { path: '/carte', changeFrequency: 'daily', priority: 0.8 },
    { path: '/stories', changeFrequency: 'daily', priority: 0.8 },
    { path: '/centres', changeFrequency: 'daily', priority: 0.7 },
    { path: '/medecins', changeFrequency: 'daily', priority: 0.7 },
    { path: '/personnels', changeFrequency: 'daily', priority: 0.6 },
    { path: '/sos', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/guide-utilisation', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/faq', changeFrequency: 'monthly', priority: 0.5 },
    { path: '/a-propos', changeFrequency: 'monthly', priority: 0.4 },
    { path: '/contact', changeFrequency: 'monthly', priority: 0.4 },
    { path: '/conditions', changeFrequency: 'yearly', priority: 0.2 },
    { path: '/confidentialite', changeFrequency: 'yearly', priority: 0.2 },
    { path: '/mentions-legales', changeFrequency: 'yearly', priority: 0.2 },
    { path: '/donnees-de-sante', changeFrequency: 'yearly', priority: 0.2 },
  ]

  return staticPaths.map(({ path, changeFrequency, priority }) => ({
    url: `${SITE_URL}${path}`,
    lastModified: now,
    changeFrequency,
    priority,
  }))
}
