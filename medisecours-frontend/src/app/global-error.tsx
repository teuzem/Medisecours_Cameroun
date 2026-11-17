'use client'

import { useState } from 'react'

/**
 * Limite d'erreur globale : remplace le layout racine quand même celui-ci
 * plante. Aucune dépendance aux providers (ni i18n, ni thème) : uniquement
 * des styles inline. Le geste "détail technique" affiche et copie le
 * rapport d'incident prêt pour le support. Aucun numéro d'aide non
 * opérationnel n'est affiché ; le support lit chaque message.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const buildReport = () => {
    const lines = [
      'MediSecours+ - Rapport technique',
      `Date : ${new Date().toISOString()}`,
      `URL : ${typeof window !== 'undefined' ? window.location.href : 'serveur'}`,
      `Incident : ${error?.name ?? 'Error'}${error?.message ? ` - ${error.message}` : ''}`,
      error?.digest ? `Digest : ${error.digest}` : null,
      typeof navigator !== 'undefined' ? `Navigateur : ${navigator.userAgent}` : null,
      error?.stack ? `\nPile :\n${error.stack.slice(0, 2000)}` : null,
    ].filter((line): line is string => Boolean(line))

    return lines.join('\n')
  }

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(buildReport())
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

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
              'linear-gradient(180deg, rgba(12,31,56,0.85) 0%, rgba(18,41,74,0.5) 55%, rgba(12,31,56,0.92) 100%), url(/images/landing/hero-consultation.jpg)',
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
                fontSize: 'clamp(6rem, 12vw, 9.5rem)',
                fontWeight: 800,
                lineHeight: 0.82,
                letterSpacing: '-0.05em',
                color: 'rgba(255,255,255,0.95)',
              }}
            >
              500
            </p>
            <p style={{ margin: '20px 0 0', fontSize: 14, fontWeight: 500, lineHeight: 1.6, color: 'rgba(255,255,255,0.8)' }}>
              Médecin et infirmière en salle.<br />
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.42)' }}>Photo : Happi Raphael (CC BY-SA 4.0)</span>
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
            padding: '48px 24px',
            background: '#FFFFFF',
          }}
        >
          <div style={{ margin: '0 auto', width: '100%', maxWidth: 500 }}>
            <h1
              style={{
                margin: 0,
                textAlign: 'center',
                fontFamily: '"Archivo", "Arial Narrow", sans-serif',
                fontSize: 'clamp(1.55rem, 0.9rem + 2.6vw, 2.4rem)',
                fontWeight: 700,
                lineHeight: 1.08,
                letterSpacing: '-0.025em',
                color: '#0F2C52',
                textWrap: 'balance',
              }}
            >
              Un incident est survenu.
            </h1>
            <p style={{ margin: '18px 0 0', textAlign: 'center', fontSize: 16, lineHeight: 1.65, color: '#4D5D72' }}>
              La page n’a pas réussi à s’afficher. Vos données sont en sécurité.
              Relancez le chargement ; si le problème revient, copiez le rapport
              technique et envoyez-le au support.
            </p>

            <div style={{ marginTop: 28, display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => retry()}
                style={{
                  minHeight: 48,
                  padding: '0 24px',
                  borderRadius: 12,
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
                  padding: '0 24px',
                  borderRadius: 12,
                  background: '#F5F2EA',
                  color: '#0F2C52',
                  fontSize: 14,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Retour à l’accueil
              </a>
            </div>

            {/* Détail technique */}
            <button
              type="button"
              onClick={() => setDetailsOpen((open) => !open)}
              aria-expanded={detailsOpen}
              style={{
                marginTop: 26,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                marginLeft: 'auto',
                marginRight: 'auto',
                background: 'none',
                border: 'none',
                padding: 0,
                fontSize: 13,
                fontWeight: 700,
                color: '#51617A',
                textDecoration: 'underline',
                textDecorationColor: '#D8D2C2',
                textUnderlineOffset: 4,
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              {detailsOpen ? 'Masquer le détail technique' : 'Afficher le détail technique'}
            </button>
            {detailsOpen ? (
              <div
                style={{
                  marginTop: 12,
                  borderRadius: 16,
                  overflow: 'hidden',
                  background: '#0B1220',
                  boxShadow: '0 12px 32px rgba(11,18,32,0.22)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 16px',
                  }}
                >
                  <span style={{ fontFamily: 'Consolas, monospace', fontSize: 10, fontWeight: 700, letterSpacing: '0.18em', color: '#7DE0C3' }}>
                    RAPPORT TECHNIQUE
                  </span>
                  <button
                    type="button"
                    onClick={copyReport}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'rgba(255,255,255,0.7)',
                      fontFamily: 'Consolas, monospace',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      padding: '6px 10px',
                      borderRadius: 8,
                    }}
                  >
                    {copied ? 'COPIÉ' : 'COPIER LE RAPPORT'}
                  </button>
                </div>
                <pre
                  style={{
                    margin: 0,
                    padding: '0 16px 16px',
                    maxHeight: 224,
                    overflow: 'auto',
                    fontFamily: 'Consolas, monospace',
                    fontSize: 11,
                    lineHeight: 1.55,
                    color: '#C9D6F2',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {buildReport()}
                </pre>
              </div>
            ) : null}

            {/* Support */}
            <div
              style={{
                marginTop: 30,
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                flexWrap: 'wrap',
                borderRadius: 16,
                background: '#EEF4EC',
                padding: 20,
              }}
            >
              <span
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#DCEBDD',
                  color: '#0E7A5F',
                  flexShrink: 0,
                }}
              >
                <svg
                  width="26"
                  height="26"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <circle cx="12" cy="12" r="3.6" />
                  <path d="m5.5 5.5 4.2 4.2M14.3 14.3l4.2 4.2M18.5 5.5l-4.2 4.2M9.7 14.3l-4.2 4.2" />
                </svg>
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0F2C52' }}>
                  Un souci persiste ?
                </p>
                <p style={{ margin: '2px 0 0', fontSize: 13, lineHeight: 1.5, color: '#3F5245' }}>
                  L’équipe MediSecours répond par email en moins de 24 h ouvrées.
                </p>
              </div>
              <a
                href="mailto:support@medisecours.batirlepays.com"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 44,
                  padding: '0 18px',
                  borderRadius: 12,
                  background: '#0F2C52',
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Écrire au support
              </a>
            </div>

            {/* Signature de la plateforme */}
            <div style={{ marginTop: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, whiteSpace: 'nowrap' }}>
              <svg viewBox="0 0 44 24" width="38" height="21" aria-hidden="true" style={{ flexShrink: 0 }}>
                <path
                  d="M2 12h9l3.5-8 4.5 16 3.5-10 3 4.5H42"
                  fill="none"
                  stroke="#0E7A5F"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <p style={{ margin: 0, display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontFamily: '"Archivo", "Arial Narrow", sans-serif', fontSize: 14, fontWeight: 800, lineHeight: 1, color: '#0F2C52' }}>
                  MediSecours+
                </span>
                <span style={{ color: '#B9C4CB' }}>·</span>
                <span style={{ fontSize: 11, lineHeight: 1, color: '#51617A' }}>
                  L’urgence médicale, partout au Cameroun.
                </span>
              </p>
            </div>
          </div>
        </main>
      </body>
    </html>
  )
}
