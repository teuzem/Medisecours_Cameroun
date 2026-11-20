'use client'

/* Enregistre le service worker dès l'ouverture de l'application :
   installation PWA, mode hors ligne et push, que l'utilisateur active
   ou non les notifications. */

import { useEffect } from 'react'
import { registerServiceWorker } from '../../lib/serviceWorker'

export default function ServiceWorkerRegistrar() {
  useEffect(() => {
    void registerServiceWorker()
      .then((registration) => registration.update())
      .catch(() => {
        // Site servi en HTTP ou navigateur sans SW : la plateforme reste utilisable.
      })
  }, [])

  return null
}
