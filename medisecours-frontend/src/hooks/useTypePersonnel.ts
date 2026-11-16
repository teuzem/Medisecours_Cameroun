'use client'

import useSWR from 'swr'

import { fetcher } from '@/lib/fetcher'
import { PERSONNEL_MOI_KEY } from '@/lib/keys'

export type MoiResponse = {
  typePersonnel?: string | null
  fonction?: string | null
  statutValidation?: string | null
  etablissement?: { id?: number | string; nom?: string; ville?: string } | null
}

/**
 * Profil du personnel connecté (type de poste, fonction, établissement).
 * La réponse est partagée entre pages et layout via SWR : une seule requête.
 * `enabled=false` évite un appel 403 sur les comptes médecins / établissements.
 */
export function usePersonnelMoi(enabled = true): MoiResponse | null {
  const { data } = useSWR<MoiResponse>(enabled ? PERSONNEL_MOI_KEY : null, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 300_000,
  })
  return data ?? null
}

/** Type de poste du personnel connecté (SAGE_FEMME, INFIRMIER, ...). */
export function useTypePersonnel(): string | null {
  return usePersonnelMoi()?.typePersonnel ?? null
}
