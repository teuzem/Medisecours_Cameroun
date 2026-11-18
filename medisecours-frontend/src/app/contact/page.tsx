import type { Metadata } from 'next'
import ContactContent from './ContactContent'

export const metadata: Metadata = {
  title: 'Nous contacter | MediSecours',
  description:
    'Support, compte, données personnelles, établissement, partenariat, presse ou simple question : chaque demande est lue par l’équipe MediSecours+, qui vous répond. En cas de danger immédiat, utilisez l’alerte SOS de la plateforme.',
}

export default function ContactPage() {
  return <ContactContent />
}
