'use client'

import { useCallback, useEffect, useState } from 'react'
import api from '../api/axios'

export type BackendStatus = 'checking' | 'up' | 'down'

/**
 * Sonde de disponibilité du backend via le proxy runtime same-origin.
 * Un backend injoignable est la cause n°1 des toasts « service indisponible » :
 * les pages d'auth l'affichent comme une bannière explicite avec nouvel essai.
 */
export function useBackendStatus(enabled = true) {
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking')

  const probe = useCallback(
    () =>
      api
        .get('/api/health', { timeout: 8000 })
        .then((): BackendStatus => 'up')
        .catch((): BackendStatus => 'down'),
    [],
  )

  const checkBackend = useCallback(async () => {
    setBackendStatus('checking')
    setBackendStatus(await probe())
  }, [probe])

  useEffect(() => {
    if (!enabled) return
    let active = true
    void probe().then((status) => {
      if (active) setBackendStatus(status)
    })
    return () => {
      active = false
    }
  }, [enabled, probe])

  return { backendStatus, setBackendStatus, checkBackend }
}
