'use client'

import HeroSection from '../components/landing/HeroSection'
import PartnerSection from '../components/landing/PartnerSection'
import FeaturesSection from '../components/landing/FeaturesSection'
import StoriesCarousel from '../components/stories/StoriesCarousel'

/**
 * Accueil — refonte complète « langage Stripe ».
 * Section par section, en partant de la base.
 */
export default function LandingPage() {
  return (
    <div className="ms-page">
      <HeroSection />
      <PartnerSection />
      <FeaturesSection />
      <StoriesCarousel />
    </div>
  )
}
