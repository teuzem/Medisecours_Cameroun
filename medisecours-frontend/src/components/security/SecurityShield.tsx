type Props = {
  className?: string
  strokeWidth?: number | string
  size?: number | string
  'aria-hidden'?: boolean | string
}

/**
 * Marque de sécurité dessinée pour la plateforme : écu sobre et serrure,
 * trait unique, sans le bouclier-coche générique des bibliothèques.
 * Hérite de `currentColor` pour s'adapter à tous les profils et thèmes.
 */
export default function SecurityShield({ className = 'h-6 w-6' }: Props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2.75 4.75 5.5v5.4c0 4.5 2.9 8.32 7.25 10.35 4.35-2.03 7.25-5.85 7.25-10.35V5.5L12 2.75Z" />
      <rect x="9.25" y="11" width="5.5" height="5" rx="1" />
      <path d="M10.6 11V9.7a1.4 1.4 0 0 1 2.8 0V11" />
    </svg>
  )
}
