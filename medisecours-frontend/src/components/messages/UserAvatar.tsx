'use client'

import { memo, useState } from 'react'
import { resolveImgPath } from '../../lib/config'

type Variant = 'user' | 'group' | 'community'

const SINGLE = { background: '#F9D6DF', color: '#B4236F' }
const COLLECTIVE = { background: '#D9FDD3', color: '#00A884' }

function palette(variant: Variant) {
  return variant === 'user' ? SINGLE : COLLECTIVE
}

function PersonIcon({ group }: { group?: 'group' | 'community' }) {
  if (group === 'community') {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" width="58%" height="58%" aria-hidden="true">
        <circle cx="9" cy="8" r="3.2" />
        <path d="M2.8 19.5c0-3.4 2.8-6.2 6.2-6.2s6.2 2.8 6.2 6.2z" />
        <circle cx="17.2" cy="9" r="2.6" opacity=".75" />
        <path d="M14.5 19.5c0-2.9.6-4.7 2.1-5.6 3 .2 5.4 2.6 5.4 5.6z" opacity=".75" />
      </svg>
    )
  }
  if (group === 'group') {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" width="60%" height="60%" aria-hidden="true">
        <circle cx="9" cy="8.5" r="3.3" />
        <path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5z" />
        <circle cx="17.5" cy="9.5" r="2.7" opacity=".78" />
        <path d="M14.8 20c0-3 .9-5.4 2.7-6.1 2.8.5 4.8 3 4.8 6.1z" opacity=".78" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" width="60%" height="60%" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
    </svg>
  )
}

const UserAvatar = memo(function UserAvatar({ user: u, size = 40, className = '', variant = 'user' }: {
  user: any
  size?: number
  className?: string
  variant?: Variant
}) {
  const [imgErrPour, setImgErrPour] = useState<string | null>(null)
  const src = (variant === 'user' ? u?.photoProfil : (u?.groupIcon ?? u?.photoProfil)) ? resolveImgPath(variant === 'user' ? u?.photoProfil : (u?.groupIcon ?? u?.photoProfil)) : null
  const name = u ? `${u.prenom || ''} ${u.nom || ''}`.trim() || String(u.displayName ?? u.titre ?? '') : '?'
  const tone = palette(variant)
  const imgErr = src !== null && imgErrPour === src

  return (
    <div
      className={`${className} relative rounded-full flex items-center justify-center shrink-0 overflow-hidden`}
      style={{ width: size, height: size, backgroundColor: tone.background, color: tone.color }}
    >
      {variant === 'user' ? <PersonIcon /> : <PersonIcon group={variant} />}
      {variant === 'user' && src && !imgErr ? (
        <img src={src} alt={name}
          className="absolute inset-0 h-full w-full rounded-full object-cover"
          onError={() => setImgErrPour(src)} />
      ) : null}
    </div>
  )
})

export default UserAvatar
