'use client'

import { usePhotoSrc } from '@/hooks/usePhotoSrc'

const SIZE_CLASSES = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
} as const

export type UserAvatarSize = keyof typeof SIZE_CLASSES

function initialsFromName(name?: string | null): string {
  return (
    (name ?? '')
      .replace(/^dr\.?\s+/i, '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || '?'
  )
}

/**
 * Avatar de compte réel : photo servie par l'API (avec repli de proxy) ou
 * initiales calculées à partir du nom. Aucune donnée factice.
 */
export default function UserAvatar({
  name,
  photo,
  size = 'md',
  className = '',
  imageClassName = '',
}: {
  name?: string | null
  photo?: string | null
  size?: UserAvatarSize
  className?: string
  imageClassName?: string
}) {
  const { src, onError } = usePhotoSrc(photo)
  const sizeClass = SIZE_CLASSES[size]

  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#0B1A33] font-semibold text-white ${sizeClass} ${className}`}
      aria-hidden={src ? undefined : true}
    >
      {src ? (
        <img
          src={src}
          alt={name ?? ''}
          onError={onError}
          className={`h-full w-full object-cover ${imageClassName}`}
        />
      ) : (
        <span className="grid h-full w-full place-items-center bg-gradient-to-br from-[#1E3A5F] to-[#14735A]">
          {initialsFromName(name)}
        </span>
      )}
    </span>
  )
}
