'use client'

import { useSyncExternalStore } from 'react'
import { isWebAuthnSupported } from '@/lib/webauthn'

const subscribe = () => () => {}
const getClientSnapshot = () => isWebAuthnSupported()
const getServerSnapshot = () => false

/**
 * Détecte le support WebAuthn de façon sûre pour l'hydration : le serveur
 * rend toujours `false`, le client s'aligne sur la vraie valeur après
 * l'hydration, sans divergence HTML ni erreur React.
 */
export function useWebAuthnSupported(): boolean {
  return useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot)
}
