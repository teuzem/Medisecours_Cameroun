/**
 * Actions partagées sur les notifications (boîte de réception in-app).
 *
 * - `markNotificationRead` : idempotent, ne repasse jamais une notification
 *   en non lue ; met à jour le compteur léger pour toute l'application.
 * - `markAllNotificationsRead` : anniversary toutes les notifications non lues.
 * - `openNotificationMailbox` : ouvre le vrai email dans la boîte mail de
 *   l'utilisateur (webmail avec recherche par Message-ID, ou client mail).
 */

import api from '@/api/axios'
import { mutate as globalMutate } from 'swr'
import { UNREAD_NOTIFICATIONS_KEY, NOTIFICATIONS_KEY } from '@/lib/keys'

export type MailboxLink = {
  method: 'webmail' | 'mailto'
  provider: string
  url: string
  subject: string
  messageId: string | null
}

export async function markNotificationRead(id: number): Promise<boolean> {
  try {
    const res = await api.post(`/api/notifications/${id}/read`)
    await globalMutate(UNREAD_NOTIFICATIONS_KEY)
    await globalMutate(NOTIFICATIONS_KEY)
    return Boolean(res.data?.marked)
  } catch {
    return false
  }
}

export async function markAllNotificationsRead(): Promise<number> {
  const res = await api.patch('/api/notifications/mark-all-read')
  await globalMutate(UNREAD_NOTIFICATIONS_KEY, { unreadCount: 0 }, { revalidate: false })
  await globalMutate(NOTIFICATIONS_KEY)
  return Number(res.data?.markedCount ?? 0)
}

export async function getMailboxLink(id: number): Promise<MailboxLink | null> {
  try {
    const res = await api.get(`/api/notifications/${id}/mailbox-link`)
    return res.data as MailboxLink
  } catch {
    return null
  }
}

/** Ouvre l'email réel dans la messagerie de l'utilisateur. */
export async function openInMailbox(id: number): Promise<MailboxLink | null> {
  const link = await getMailboxLink(id)
  if (!link?.url) return null
  if (link.method === 'mailto') {
    window.location.href = link.url
  } else {
    window.open(link.url, '_blank', 'noopener,noreferrer')
  }
  return link
}
