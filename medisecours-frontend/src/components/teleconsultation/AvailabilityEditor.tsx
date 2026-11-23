'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import WeekGridEditor, { type WeekSlot } from './WeekGridEditor'
import AbsenceEditor from './AbsenceEditor'
import type { AvailabilityBlock } from './types'

type Props = {
  apiBase: string
  medecinId: string
  initial: AvailabilityBlock[]
  notify: (message: string, kind?: 'success' | 'error') => void
}

const FR_DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

/**
 * Planning du médecin. Les blocs servent à la réservation des créneaux et sont
 * aussi recopiés dans le format historique affiché sur le profil public.
 */
export default function AvailabilityEditor({ apiBase, medecinId, initial, notify }: Props) {
  const { t } = useTranslation()
  const [blocks, setBlocks] = useState<AvailabilityBlock[]>(initial)
  const asSlots: WeekSlot[] = blocks.filter((item) => item.jourSemaine !== null).map((item) => ({
    id: item.id,
    day: Number(item.jourSemaine),
    start: item.heureDebut,
    end: item.heureFin,
  }))

  const save = async (slots: WeekSlot[]) => {
    try {
      const next: AvailabilityBlock[] = slots.map((slot) => ({
        id: slot.id.startsWith('local-') ? `local-${crypto.randomUUID()}` : slot.id,
        jourSemaine: slot.day,
        dateExacte: null,
        heureDebut: slot.start,
        heureFin: slot.end,
        actif: true,
      }))
      await api.put(`${apiBase}/medecins/${medecinId}/disponibilites`, { items: next })
      const legacy = slots.map((slot) => ({
        jour: FR_DAYS[slot.day],
        debut: slot.start,
        fin: slot.end,
      }))
      await api.patch(`/api/users/${medecinId}`, { disponibilites: legacy }, {
        headers: { 'Content-Type': 'application/merge-patch+json' },
      })
      setBlocks(next)
      notify(t('teleconsultation.availability.saved'))
    } catch {
      notify(t('teleconsultation.messages.error'), 'error')
    }
  }

  return (
    <>
      <WeekGridEditor initial={asSlots} onSave={save} />
      <AbsenceEditor medecinId={medecinId} notify={notify} />
    </>
  )
}
