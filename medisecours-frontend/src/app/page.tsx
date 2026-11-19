'use client'

import HeroSection from '../components/landing/HeroSection'
import PartnerSection from '../components/landing/PartnerSection'

/**
 * Accueil — refonte complète « langage Stripe ».
 * Section par section, en partant de la base.
 */
export default function LandingPage() {
  return (
    <div className="ms-page">
      <HeroSection />
      <PartnerSection />
    </div>
  )
}
