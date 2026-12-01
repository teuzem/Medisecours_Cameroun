'use client'

import { useId, useState, type ReactNode } from 'react'

/**
 * Révèle le contenu complet d'un texte tronqué.
 *
 * - `title` natif pour la souris ;
 * - infobulle au focus clavier et au tap sur mobile ;
 * - fermeture avec Échap, au blur et au second clic.
 */
export default function TooltipInfo({ text, children, className = '' }: {
  text?: string | number | null
  children: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const content = text === null || text === undefined || text === '' ? null : String(text)
  if (!content) return <>{children}</>

  return (
    <span
      className={`relative inline-flex min-w-0 max-w-full align-bottom ${className}`}
      title={content}
      tabIndex={0}
      aria-describedby={open ? id : undefined}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onClick={() => setOpen((value) => !value)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false)
      }}
    >
      {children}
      {open && (
        <span
          role="tooltip"
          id={id}
          className="pointer-events-none absolute left-0 top-full z-[9999] mt-1.5 w-max max-w-xs whitespace-normal rounded-lg bg-slate-900 px-2.5 py-1.5 text-left text-xs font-normal leading-snug text-white shadow-xl dark:bg-slate-700"
        >
          {content}
        </span>
      )}
    </span>
  )
}
