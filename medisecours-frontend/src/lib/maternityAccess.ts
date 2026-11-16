'use client'

import useSWR from 'swr'
import { useAuth } from '../hooks/useAuth'
import { fetcher } from './fetcher'
import { PATIENT_MATERNITE_KEY, PATIENT_VACCINATIONS_KEY } from './keys'

/**
 * Accès aux modules maternité réservés à la patiente :
 *
 *  - « Ma grossesse » : patientes ayant déclaré être enceinte (inscription
 *    ou espace patient) ou ayant un suivi de grossesse ouvert par la
 *    sage-femme.
 *  - « Vaccination enfant » : patientes ayant accouché sur la plateforme
 *    (accouchement enregistré), pour le carnet EPI de l'enfant.
 *
 * L'API tranche : 403 ⇒ accès refusé. En cas d'erreur réseau/5xx, on ne
 * masque pas le module (la page affiche son propre état d'erreur) - seule
 * une réponse 403 explicite bloque l'accès.
 */
const isForbidden = (error: unknown): boolean =>
  Boolean((error as { response?: { status?: number } } | null | undefined)?.response?.status === 403)

export function useMaternityAccess() {
  const { isAuthenticated } = useAuth()
  const swrOptions = { shouldRetryOnError: false, revalidateOnFocus: false } as const

  const {
    data: materniteData,
    error: materniteError,
    mutate: mutateMaternite,
  } = useSWR(isAuthenticated ? PATIENT_MATERNITE_KEY : null, fetcher, swrOptions)

  const {
    data: vaccinationsData,
    error: vaccinationsError,
    mutate: mutateVaccinations,
  } = useSWR(isAuthenticated ? PATIENT_VACCINATIONS_KEY : null, fetcher, swrOptions)

  const materniteDenied = isForbidden(materniteError)
  const vaccinationsDenied = isForbidden(vaccinationsError)

  return {
    /** true si la patiente a le droit d'utiliser « Ma grossesse ». */
    materniteEntitled: !materniteDenied,
    /** true si la patiente a le droit d'utiliser « Vaccination enfant ». */
    vaccinationsEntitled: !vaccinationsDenied,
    materniteData,
    vaccinationsData,
    materniteError,
    vaccinationsError,
    mutateMaternite,
    mutateVaccinations,
    materniteLoading: isAuthenticated && materniteData === undefined && materniteError === undefined,
    vaccinationsLoading: isAuthenticated && vaccinationsData === undefined && vaccinationsError === undefined,
  }
}
