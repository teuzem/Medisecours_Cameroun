import type { Metadata } from 'next'
import ContactContent from './ContactContent'

export const metadata: Metadata = {
  title: 'Nous contacter | MediSecours',
  description:
    'Une question sur votre compte, un signalement, une demande de partenariat ou de données personnelles : écrivez à l’équipe MediSecours. Réponse sous quelques jours ouvrés. En cas d’urgence vitale, utilisez l’alerte SOS de la plateforme.',
}

export default function ContactPage() {
  return <ContactContent />
}
