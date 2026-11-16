import type { Metadata } from 'next'
import FaqContent from './FaqContent'

export const metadata: Metadata = {
  title: 'Questions fréquentes | MediSecours',
  description:
    'Réponses aux questions fréquentes sur MediSecours : premiers soins sans compte, validation des comptes, recherche globale, lettre santé, données personnelles et contact.',
}

export default function FaqPage() {
  return <FaqContent />
}
