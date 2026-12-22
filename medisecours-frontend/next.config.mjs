const isProduction = process.env.NODE_ENV === 'production'

// NOTE : les appels `/api/*` ne passent plus par un rewrite figé au build.
// Ils sont relayés à l'exécution par `src/app/api/[...path]/route.ts`, qui lit
// `API_BASE_URL` (ou `NEXT_PUBLIC_API_BASE_URL`) à chaque requête - un build
// sans la variable fonctionne dès qu'elle est fournie au runtime.

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProduction ? '' : " 'unsafe-eval'"} https://accounts.google.com https://maps.googleapis.com https://maps.gstatic.com https://forge.butterfly-effect.dev https://api.mapbox.com https://meet.jit.si`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com https://api.mapbox.com",
  "style-src-elem 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com https://api.mapbox.com",
  `img-src 'self' data: blob: https: https://flagcdn.com https://cdn.simpleicons.org https://media.giphy.com https://cdn.jsdelivr.net https://unpkg.com ${isProduction ? '' : 'http://127.0.0.1:8000 http://localhost:8000'}`,
  "font-src 'self' data: https://fonts.gstatic.com",
  "worker-src 'self' blob:",
  `media-src 'self' blob: https:${isProduction ? '' : ' http://127.0.0.1:8000 http://localhost:8000'}`,
  `connect-src 'self'
    wss://ws.medisecours.batirlepays.com
    https://api.medisecours.batirlepays.com
    https://accounts.google.com
    https://maps.googleapis.com https://maps.gstatic.com
    https://forge.butterfly-effect.dev
    https://api.mapbox.com https://*.tiles.mapbox.com https://events.mapbox.com
    https://meet.jit.si wss://meet.jit.si
    https://nominatim.openstreetmap.org
    https://router.project-osrm.org https://routing.openstreetmap.de
    https://tile.openstreetmap.org https://server.arcgisonline.com https://tile.opentopomap.org
    https://tessdata.projectnaptha.com
    ${isProduction ? '' : 'http://127.0.0.1:8000 http://localhost:8000 ws://127.0.0.1:8081 ws://localhost:8081'}`.replace(/\s+/g, ' '),
  "frame-src 'self' https://accounts.google.com https://www.google.com https://maps.google.com https://meet.jit.si https://www.youtube-nocookie.com https://www.youtube.com https://www.tiktok.com https://www.instagram.com https://www.facebook.com https://player.vimeo.com https://www.dailymotion.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  ...(isProduction ? ['upgrade-insecure-requests'] : []),
].join('; ')

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self), display-capture=(self)' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  ...(isProduction
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' }]
    : []),
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // Photography on the landing page is served from Unsplash (real photos,
  // never AI-generated). next/image refuses remote hosts unless declared.
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
    ],
  },
  // Accepte les noms exacts du projet de référence Manus (VITE_FRONTEND_FORGE_*)
  // comme alias des NEXT_PUBLIC_FRONTEND_FORGE_* inlinés au build par Next.js.
  // Sans ce mapping, ces variables seraient ignorées sur un build non-Docker
  // (Vercel/Netlify) et la carte retomberait silencieusement sur Leaflet.
  env: {
    NEXT_PUBLIC_FRONTEND_FORGE_API_KEY:
      process.env.NEXT_PUBLIC_FRONTEND_FORGE_API_KEY ||
      process.env.VITE_FRONTEND_FORGE_API_KEY ||
      process.env.NEXT_PUBLIC_BUILT_IN_FORGE_API_KEY ||
      process.env.BUILT_IN_FORGE_API_KEY ||
      '',
    NEXT_PUBLIC_FRONTEND_FORGE_API_URL:
      process.env.NEXT_PUBLIC_FRONTEND_FORGE_API_URL ||
      process.env.VITE_FRONTEND_FORGE_API_URL ||
      process.env.NEXT_PUBLIC_BUILT_IN_FORGE_API_URL ||
      process.env.BUILT_IN_FORGE_API_URL ||
      'https://forge.butterfly-effect.dev',
    NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN:
      process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ||
      process.env.VITE_MAPBOX_ACCESS_TOKEN ||
      process.env.MAPBOX_ACCESS_TOKEN ||
      '',
  },
  async headers() {
    return [
      // Le service worker doit toujours être revalidé : un SW périmé empêcherait
      // l'installation PWA et la réception des notifications push après un déploiement.
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, must-revalidate' }],
      },
      {
        source: '/.well-known/:path*',
        headers: [
          { key: 'Content-Type', value: 'application/json' },
          { key: 'Cache-Control', value: 'public, max-age=3600' },
        ],
      },
      { source: '/:path*', headers: securityHeaders },
    ]
  },
}

export default nextConfig
