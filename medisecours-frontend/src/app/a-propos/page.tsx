import type { Metadata } from 'next'
import AboutContent from './AboutContent'

export const metadata: Metadata = {
  title: 'À propos | MediSecours',
  description:
    'MediSecours est la plateforme de santé du Cameroun : premiers soins vérifiables, orientation par symptômes, carte des structures réelles, SOS géolocalisé et circuit de soins tracé entre patients, médecins et établissements. Découvrez l’équipe camerounaise à Yaoundé derrière la plateforme.',
}

export default function AboutPage() {
  return <AboutContent />
}
