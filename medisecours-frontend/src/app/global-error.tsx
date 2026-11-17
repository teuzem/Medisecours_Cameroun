'use client'

/**
 * Limite d'erreur globale : remplace le layout racine quand même celui-ci
 * plante. Aucune dépendance aux providers (ni i18n, ni thème), uniquement
 * des styles inline. La référence digest est affichée pour le support.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  const digest = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('digest') : null
  const code = error?.digest ?? digest ?? null

  return (
    <html lang="fr">
      <head>
        <title>MediSecours+ · Incident technique</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content="Une erreur est survenue sur MediSecours+. Vos données sont en sécurité." />
      </head>
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'stretch',
          background: '#FBFAF6',
          fontFamily: '"Source Sans 3", "Segoe UI", system-ui, -apple-system, sans-serif',
          color: '#0F2C52',
        }}
      >
        {/* Panneau photo */}
        <div
          style={{
            flex: '1 1 46%',
            minHeight: '100dvh',
            position: 'relative',
            display: 'none',
            alignItems: 'flex-end',
            padding: '48px',
            backgroundImage:
              'linear-gradient(180deg, rgba(13,35,64,0.88) 0%, rgba(30,58,95,0.55) 55%, rgba(13,35,64,0.92) 100%), url(/images/landing/hero-consultation.jpg)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
          className="ge-photo"
        >
          <div>
            <p
              aria-hidden="true"
              style={{
                margin: 0,
                fontFamily: '"Archivo", "Arial Narrow", sans-serif',
                fontSize: 'clamp(6rem, 12vw, 10rem)',
                fontWeight: 800,
                lineHeight: 0.85,
                color: 'rgba(255,255,255,0.92)',
                letterSpacing: '-0.03em',
              }}
            >
              500
            </p>
            <p style={{ margin: '18px 0 0', fontSize: 12, color: 'rgba(255,255,255,0.6)', lineHeight: 1.6 }}>
              Médecin et infirmière en salle · Photo : Happi Raphael (CC BY-SA 4.0)
            </p>
          </div>
          <style>{'@media (min-width: 1024px) { .ge-photo { display: flex !important; } }'}</style>
        </div>

        {/* Panneau contenu */}
        <main
          role="alert"
          style={{
            flex: '1 1 54%',
            minHeight: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            padding: '40px 24px',
            background: '#FFFFFF',
          }}
        >
          <div style={{ margin: '0 auto', width: '100%', maxWidth: 480 }}>
            <span
              style={{
                display: 'inline-block',
                border: '1px solid #E4DED0',
                background: '#FBFAF6',
                padding: '6px 12px',
                fontFamily: 'Consolas, monospace',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                color: '#51617A',
              }}
            >
              INCIDENT TECHNIQUE
            </span>
            <h1
              style={{
                margin: '18px 0 0',
                fontFamily: '"Archivo", "Arial Narrow", sans-serif',
                fontSize: 'clamp(1.6rem, 4vw, 2.3rem)',
                fontWeight: 700,
                lineHeight: 1.15,
                letterSpacing: '-0.015em',
                color: '#0F2C52',
              }}
            >
              Un incident est survenu
            </h1>
            <p style={{ margin: '14px 0 0', fontSize: 16, lineHeight: 1.65, color: '#4D5D72' }}>
              La page n’a pas réussi à s’afficher. Vos données sont en sécurité.
              Relancez le chargement ; si l’erreur revient, transmettez la référence
              ci-dessous au support.
            </p>

            {code ? (
              <p
                style={{
                  margin: '16px 0 0',
                  fontFamily: 'Consolas, monospace',
                  fontSize: 12,
                  color: '#8A97A8',
                }}
              >
                Référence : <span style={{ color: '#0F2C52', fontWeight: 700 }}>{code}</span>
              </p>
            ) : null}

            <div style={{ marginTop: 26, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button
                type="button"
                onClick={() => retry()}
                style={{
                  minHeight: 48,
                  padding: '0 22px',
                  borderRadius: 9,
                  border: 'none',
                  background: '#0F2C52',
                  color: '#FFFFFF',
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Réessayer
              </button>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- document global de secours : navigation client impossible, on force un rechargement complet */}
              <a
                href="/"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 48,
                  padding: '0 22px',
                  borderRadius: 9,
                  border: '1px solid #E4DED0',
                  background: '#FFFFFF',
                  color: '#0F2C52',
                  fontSize: 14,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Retour à l’accueil
              </a>
            </div>

            <div style={{ marginTop: 30, borderTop: '1px solid #EDE9DF', paddingTop: 20 }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: '#0F2C52' }}>
                Ça ne va toujours pas ?
              </p>
              <p style={{ margin: '10px 0 0', fontSize: 14, lineHeight: 1.8 }}>
                <a href="mailto:contact@medisecours.batirlepays.com" style={{ color: '#1E3A5F', fontWeight: 700 }}>
                  contact@medisecours.batirlepays.com
                </a>
              </p>
            </div>
          </div>
        </main>
      </body>
    </html>
  )
}
