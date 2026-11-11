'use client'

import { renderIcon, getIconNameForCategory } from '../../lib/iconMapping'

const sizes = { sm: 'w-8 h-8', md: 'w-11 h-11', lg: 'w-14 h-14' }
const iconSizes = { sm: 20, md: 26, lg: 32 }

export function CategoryIcon({ iconName, categoryName = '', size = 'md', className = '' }: {
  iconName?: string
  categoryName?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const resolved = iconName || getIconNameForCategory(categoryName)

  return (
    <span className={`inline-flex flex-shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-500 dark:bg-white/5 dark:text-mint-300 ${sizes[size]} ${className}`}>
      {renderIcon(resolved, { width: iconSizes[size], height: iconSizes[size], color: 'currentColor' })}
    </span>
  )
}
