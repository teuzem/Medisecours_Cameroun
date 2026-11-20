'use client'

import { useEffect } from 'react'
import CartePage from '../../carte/page'

/**
 * Route d'intégration de la VRAIE page /carte dans les démonstrations de
 * la page d'accueil. Aucun composant n'est dupliqué : on monte exactement
 * la page de production, avec ses propres appels API et son moteur de carte.
 * Le chrome global (header/footer) est masqué uniquement dans ce contexte.
 */
export default function DemoCartePage() {
  useEffect(() => {
    document.documentElement.classList.add('ms-demo-embed')
    return () => document.documentElement.classList.remove('ms-demo-embed')
  }, [])

  return <CartePage />
}
