'use client'

import { useMemo } from 'react'
import useSWR from 'swr'

export type CatalogueType = { value: string; label: string; groupe: string }

export type Catalogue = {
  types: CatalogueType[]
  regions: string[]
  statuts: string[]
  verification: string[]
}

/**
 * Charge le catalogue de référence partagé par la carte et les tableaux de
 * bord (types d'établissements, régions, statuts, vérification).
 *
 * Les données sont mises en cache par SWR : un seul aller-retour réseau pour
 * toutes les pages qui en ont besoin, sans ressaisie manuelle.
 */
export function useCatalogue() {
  const { data, isLoading, error } = useSWR<Catalogue>('/api/carte/catalogue')

  const groups = useMemo(
    () => [...new Set((data?.types ?? []).map((item) => item.groupe))],
    [data],
  )

  const typeLabel = useMemo(
    () => (value?: string | null) => {
      if (!value) return ''
      return data?.types.find((item) => item.value === value)?.label ?? value.replaceAll('_', ' ')
    },
    [data],
  )

  return {
    catalogue: data,
    types: data?.types ?? [],
    regions: data?.regions ?? [],
    statuts: data?.statuts ?? [],
    verification: data?.verification ?? [],
    groups,
    typeLabel,
    isLoading,
    error,
  }
}
