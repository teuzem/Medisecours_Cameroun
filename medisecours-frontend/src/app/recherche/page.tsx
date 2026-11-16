import { Suspense } from 'react'
import type { Metadata } from 'next'
import SearchResults from './SearchResults'

export const metadata: Metadata = {
  title: 'Recherche | MediSecours',
  description:
    'Recherchez sur toute la plateforme MediSecours : médecins, personnels de santé, établissements, maladies, protocoles de premiers soins et catégories médicales.',
  robots: { index: false, follow: true },
}

export default function RecherchePage() {
  return (
    <Suspense fallback={null}>
      <SearchResults />
    </Suspense>
  )
}
