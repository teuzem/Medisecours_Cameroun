'use client'

/**
 * Icône « Vue unique » fidèle à WhatsApp : cercle dont la moitié gauche
 * est un trait plein fin, la moitié droite est en pointillés, avec le
 * chiffre 1 au centre. Mêmes proportions à toutes les tailles : seul
 * l’attribut width/height change, le dessin reste identique.
 */
export default function ViewOnceIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M12 3.5 A8.5 8.5 0 0 0 12 20.5" stroke="currentColor" strokeWidth="2.35" strokeLinecap="round" />
      <path d="M12 3.5 A8.5 8.5 0 0 1 12 20.5" stroke="currentColor" strokeWidth="2.35" strokeDasharray="3.1 2.2" strokeLinecap="round" />
      <text x="12" y="12.4" textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="700" fill="currentColor">1</text>
    </svg>
  )
}
