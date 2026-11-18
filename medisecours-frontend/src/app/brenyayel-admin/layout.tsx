import type { Metadata } from 'next'

// Portail volontairement non référencé : aucune route du site n'y mène,
// il est exclu des moteurs de recherche et non divulgué.
export const metadata: Metadata = {
  title: 'Administration',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
}

export default function AdminPortalLayout({ children }: { children: React.ReactNode }) {
  return children
}
