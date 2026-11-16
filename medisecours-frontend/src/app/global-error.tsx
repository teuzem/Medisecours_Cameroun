'use client'

/**
 * Dernier recours : rend un écran de récupération minimal SANS providers
 * (ni i18n, ni thème) lorsque même le layout racine échoue. Le digest de
 * l'erreur est affiché pour le support.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#FBFAF6',
          color: '#0F2C52',
          fontFamily:
            'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          padding: '2rem 1.25rem',
        }}
      >
        <main style={{ maxWidth: 480, textAlign: 'center' }} role="alert">
          <p
            style={{
              margin: 0,
              fontSize: 12,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#B45309',
              fontWeight: 700,
            }}
          >
            MédiSecours+
          </p>
          <h1 style={{ margin: '0.75rem 0 0', fontSize: '1.5rem', fontWeight: 700 }}>
            Une erreur est survenue
          </h1>
          <p style={{ margin: '0.75rem 0 0', fontSize: '0.95rem', lineHeight: 1.6, color: '#4D5D72' }}>
            La page n’a pas pu s’afficher. Réessayez ; si le problème persiste, communiquez ce code au support.
          </p>
          {error?.digest ? (
            <p
              style={{
                margin: '0.75rem 0 0',
                fontSize: '0.8rem',
                color: '#8A97A8',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
            >
              Code : {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => reset()}
            style={{
              marginTop: '1.5rem',
              minHeight: 44,
              padding: '0 1.5rem',
              borderRadius: 10,
              border: 'none',
              background: '#0F2C52',
              color: '#fff',
              fontSize: '0.9rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Réessayer
          </button>
        </main>
      </body>
    </html>
  )
}
