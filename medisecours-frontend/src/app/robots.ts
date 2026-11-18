import type { MetadataRoute } from 'next'

const SITE_URL = 'https://medisecours.batirlepays.com'

/**
 * Politique d'indexation : le contenu public est indexable ; les espaces
 * authentifiés, les API et les écrans transactionnels ne le sont pas.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/admin',
          '/brenyayel-admin',
          '/medecin',
          '/personnel',
          '/patient',
          '/espace-etablissement',
          '/profil',
          '/messages',
          '/notifications',
          '/recherche',
          '/newsletter',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
