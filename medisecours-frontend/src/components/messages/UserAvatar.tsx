'use client'

import { memo, useState } from 'react'
import { resolveImgPath } from '../../lib/config'

type Variant = 'user' | 'group' | 'community'

const PALETTE: Array<{ background: string; color: string }> = [
  { background: '#FCE4EC', color: '#C2185B' },
  { background: '#E1F5E9', color: '#00A884' },
  { background: '#E3F2FD', color: '#1976D2' },
  { background: '#F3E5F5', color: '#8E24AA' },
  { background: '#FFF3E0', color: '#EF6C00' },
  { background: '#E8F5E9', color: '#2E7D32' },
]

function palette(name?: string) {
  const sum = (name ?? '').split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
  return PALETTE[sum % PALETTE.length]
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
  const [imgErr, setImgErr] = useState(false)
  const src = u?.photoProfil ? resolveImgPath(u.photoProfil) : null
  const name = u ? `${u.prenom || ''} ${u.nom || ''}`.trim() || String(u.displayName ?? u.titre ?? '') : '?'
  const tone = palette(name)

  if (variant === 'user' && src && !imgErr) {
    return (
      <img src={src} alt={name}
        className={`${className} rounded-full object-cover ring-2 ring-white shrink-0`}
        style={{ width: size, height: size }} onError={() => setImgErr(true)} />
    )
  }

  return (
    <div
      className={`${className} rounded-full flex items-center justify-center shrink-0`}
      style={{ width: size, height: size, backgroundColor: tone.background, color: tone.color }}
    >
      {variant === 'user' ? <PersonIcon /> : <PersonIcon group={variant} />}
    </div>
  )
})

export default UserAvatar
