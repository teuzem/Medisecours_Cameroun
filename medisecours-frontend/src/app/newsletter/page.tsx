import { Suspense } from 'react'
import type { Metadata } from 'next'
import NewsletterContent from './NewsletterContent'

export const metadata: Metadata = {
  title: 'Lettre santé | MediSecours',
  description:
    'Confirmation d’inscription et désinscription de la lettre santé MediSecours : conseils santé, prévention et nouveautés de la plateforme, quelques fois par mois, sans spam.',
  robots: { index: false, follow: true },
}

export default function NewsletterPage() {
  return (
    <Suspense fallback={null}>
      <NewsletterContent />
    </Suspense>
  )
}
