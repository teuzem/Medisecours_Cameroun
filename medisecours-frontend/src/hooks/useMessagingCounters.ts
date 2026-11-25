import useSWR from 'swr'
import { fetcher } from '../lib/fetcher'
import { useAuth } from './useAuth'
import { MESSAGING_COUNTERS_KEY } from '../lib/keys'

export type MessagingCounters = {
  unreadMessages: number
  unreadNotifications: number
  conversations: number
  filters: {
    toutes: number
    nonlues: number
    favoris: number
    groupes: number
    appelsManques: number
  }
}

const EMPTY: MessagingCounters = {
  unreadMessages: 0,
  unreadNotifications: 0,
  conversations: 0,
  filters: { toutes: 0, nonlues: 0, favoris: 0, groupes: 0, appelsManques: 0 },
}

/**
 * Une seule source de vérité pour les badges de tous les rôles.
 * Rafraîchi par le WebSocket, par le focus et par les messages du service worker.
 */
export function useMessagingCounters() {
  const { user } = useAuth()
  const { data, mutate } = useSWR<MessagingCounters>(user ? MESSAGING_COUNTERS_KEY : null, fetcher, {
    revalidateOnFocus: true,
    fallbackData: EMPTY,
  })

  return {
    ...EMPTY,
    ...data,
    filters: { ...EMPTY.filters, ...data?.filters },
    refresh: () => mutate(),
    mutate,
  }
}
