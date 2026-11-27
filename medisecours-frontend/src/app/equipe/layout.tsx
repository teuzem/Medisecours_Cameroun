import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Notre équipe | MediSecours',
  description:
    'Découvrez les fondateurs et les membres de l’équipe MediSecours à Yaoundé : leurs portraits, leurs fonctions et leurs liens publics vérifiés.',
}

export default function TeamLayout({ children }: { children: React.ReactNode }) {
  return children
}
