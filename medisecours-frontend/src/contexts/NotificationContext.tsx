'use client'

/**
 * NotificationContext - MediSecours+
 *
 * Architecture "Optimistic Update + Persist" :
 * - Les compteurs de messages et de notifications ont chacun leur endpoint SWR.
 * - Le WebSocket revalide les notifications persistées après un nouveau message.
 * - Les dropdowns (notifications, messages) fetchent leurs données ON DEMAND au clic.
 * - Aucun double-write entre WebSocket et SWR → plus de désynchronisation.
 */

import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '../hooks/useAuth'
import { useUnreadCount } from '../hooks/useUnreadCount'
import { useConsultationCount } from '../hooks/useConsultationCount'
import { useWebSocket } from '../hooks/useWebSocket'
import useSWR, { mutate as globalMutate } from 'swr'
import api from '../api/axios'
import SosSireneBanner from '../components/ui/SosSireneBanner'
import PushPermissionGate from '../components/settings/PushPermissionGate'
import i18n, { changeLanguage } from '../i18n'
import {
  CONVERSATIONS_KEY,
  MESSAGING_COUNTERS_KEY,
  NOTIFICATIONS_KEY,
  UNREAD_MESSAGES_KEY,
  UNREAD_NOTIFICATIONS_KEY,
} from '../lib/keys'
import { markAllNotificationsRead, markNotificationRead, openInMailbox } from '../lib/notifications'

const rawFetcher = async (url: string) => {
  const res = await api.get(url)
  return res.data
}

export interface NotifItem {
  id: string
  type: 'message' | 'consultation_open' | 'consultation_closed' | 'consultation_accepted' | 'notification' | 'email'
  title: string
  description: string
  time: string
  unread: boolean
  href: string
  sender?: any
}

interface NotificationContextValue {
  notifications: NotifItem[]
  notifLoading: boolean
  unreadCount: number
  consultationCount: number
  pendingConsultationCount: number
  notificationCount: number
  openNotif: () => Promise<void>
  dismissNotif: (id: string, href?: string, isEmail?: boolean) => Promise<void>
  clearAllNotifications: () => Promise<void>
  closeNotif: () => void
  notifOpen: boolean
  msgNotifications: NotifItem[]
  msgLoading: boolean
  msgOpen: boolean
  openMsg: () => Promise<void>
  dismissMsg: (id: string, href?: string) => Promise<void>
  markConversationAsRead: (convId: string) => Promise<void>
  closeMsg: () => void
  msgDisplayCount: number
  activeConversationId: string | null
  setActiveConversationId: (id: string | null) => void
  subscribeToMessages: (handler: (msg: any) => void) => () => void
  subscribeToProfileChanges: (handler: (data: any) => void) => () => void
  onlineUsers: Set<string>
  sosAlerte: any | null
  sireneActivee: boolean
  sirenAudioUnlocked: boolean
  unlockSirenAudio: () => void
  couperSirene: () => void
  dismissSosAlerte: () => void
  subscribeToSos: (handler: (type: string, payload: any) => void) => () => void
}

const NotificationCtx = createContext<NotificationContextValue>(null!)

function msgHref(convId: string | number, user: any): string {
  const roles: string[] = user?.roles ?? []
  const base = roles.includes('ROLE_MEDECIN') ? '/medecin'
    : roles.includes('ROLE_PERSONNEL') ? '/chat'
      : roles.includes('ROLE_ADMIN') ? '/messages'
        : '/patient'
  return `${base}?conversation=${convId}`
}

function notificationHref(link: string | null | undefined, user: any): string {
  if (!link) {
    return user?.roles?.includes('ROLE_MEDECIN')
      ? '/medecin/notifications'
      : '/notifications'
  }
  if (link.startsWith('/messages')) {
    const base = user?.roles?.includes('ROLE_MEDECIN') ? '/medecin' : '/patient'
    return `${base}/messages${link.slice('/messages'.length)}`
  }
  // Anciennes notifications créées avec le lien générique : on résout selon le rôle.
  if (link === '/securite' || link.startsWith('/securite?')) {
    const roles: string[] = user?.roles ?? []
    if (roles.includes('ROLE_ADMIN')) return '/admin/securite'
    if (roles.includes('ROLE_ETABLISSEMENT')) return '/espace-etablissement/securite'
    if (roles.includes('ROLE_MEDECIN')) return '/medecin/securite'
    if (roles.includes('ROLE_PERSONNEL')) return '/personnel/securite'
    return '/patient/securite'
  }
  return link
}

function conversationIdFromHref(href: string | null | undefined): string | null {
  if (!href) return null
  try {
    const url = new URL(href, 'https://medisecours.local')
    return url.searchParams.get('conversation')
  } catch {
    return href.match(/[?&]conversation=([^&]+)/)?.[1] ?? null
  }
}

function notificationToItem(notification: any, user: any): NotifItem {
  const type = notification.type === 'message_received'
    ? 'message'
    : notification.type === 'email'
      ? 'email'
      : notification.type === 'consultation_accepted'
        ? 'consultation_accepted'
        : notification.type === 'consultation_closed'
          ? 'consultation_closed'
          : 'notification'

  return {
    id: `notif-${notification.id}`,
    type,
    title: notification.title || i18n.t('common.notifications.fallbackTitle'),
    description: notification.body || i18n.t('common.notifications.fallbackBody'),
    time: notification.createdAt,
    unread: !notification.readAt,
    href: notificationHref(notification.link, user),
  }
}

function msgToItem(m: any, rawId: (v: any) => any, user?: any): NotifItem {
  return {
    id: `msg-${m.id}`,
    type: 'message' as const,
    title: m.contenu?.slice(0, 80) || i18n.t('common.notifications.messageFallback'),
    description: m.contenu?.slice(0, 80) || i18n.t('common.notifications.messageFallback'),
    time: m.createdAt,
    unread: true,
    href: msgHref(rawId(m.conversation), user),
    sender: typeof m.expediteur === 'object' ? m.expediteur : null,
  }
}

/** Extrait les messages non lus d'une réponse API (hydra:member ou tableau brut). */
function extractMsgs(data: any): any[] {
  return data?.['hydra:member'] ?? data?.member ?? (Array.isArray(data) ? data : [])
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user, token } = useAuth()
  const { unreadCount } = useUnreadCount()
  const unreadMessagesCount = unreadCount || 0
  const { consultationCount: openConsultationCount } = useConsultationCount()
  const router = useRouter()

  // Compteur de notifications persistées
  const { data: notificationCountData } = useSWR(
    user ? UNREAD_NOTIFICATIONS_KEY : null,
    rawFetcher,
    { revalidateOnFocus: true }
  )
  const pendingConsultationCount = openConsultationCount

  // États dropdown
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifLoading, setNotifLoading] = useState(false)
  const [notifications, setNotifications] = useState<NotifItem[]>([])

  const [msgOpen, setMsgOpen] = useState(false)
  const [msgLoading, setMsgLoading] = useState(false)
  const [msgItems, setMsgItems] = useState<NotifItem[]>([])

  // Event Bus WebSocket
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set())
  const messageHandlers = React.useRef<((msg: any) => void)[]>([])
  const profileChangeHandlers = React.useRef<((data: any) => void)[]>([])
  const receivedMessageIds = React.useRef<Set<string>>(new Set())
  const conversationReadRequests = React.useRef<Map<string, Promise<void>>>(new Map())

  const subscribeToMessages = useCallback((handler: (msg: any) => void) => {
    messageHandlers.current.push(handler)
    return () => {
      messageHandlers.current = messageHandlers.current.filter((h) => h !== handler)
    }
  }, [])

  const subscribeToProfileChanges = useCallback((handler: (data: any) => void) => {
    profileChangeHandlers.current.push(handler)
    return () => {
      profileChangeHandlers.current = profileChangeHandlers.current.filter((h) => h !== handler)
    }
  }, [])

  // État SOS temps réel (postes de l'établissement + répondants)
  const [sosAlerte, setSosAlerte] = useState<any | null>(null)
  const [sireneActivee, setSireneActivee] = useState(false)
  const sosHandlers = React.useRef<((type: string, payload: any) => void)[]>([])
  const audioCtxRef = React.useRef<AudioContext | null>(null)
  const sirenNodesRef = React.useRef<{ osc: OscillatorNode; lfo: OscillatorNode; gain: GainNode } | null>(null)
  const vibrationTimerRef = React.useRef<number | null>(null)
  const sirenChannelRef = React.useRef<BroadcastChannel | null>(null)
  const sirenHydratedRef = React.useRef(false)
  const [sirenAudioUnlocked, setSirenAudioUnlocked] = useState(false)

  const subscribeToSos = useCallback((handler: (type: string, payload: any) => void) => {
    sosHandlers.current.push(handler)
    return () => {
      sosHandlers.current = sosHandlers.current.filter((h) => h !== handler)
    }
  }, [])

  const getAudioCtx = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null
    try {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext
      if (!Ctor) return null
      if (!audioCtxRef.current) audioCtxRef.current = new Ctor()
      if (audioCtxRef.current.state === 'suspended') void audioCtxRef.current.resume()
      return audioCtxRef.current
    } catch {
      return null
    }
  }, [])

  /** Bip court d'alerte (création d'alerte : notification, pas sirène). */
  const playChime = useCallback(() => {
    const ctx = getAudioCtx()
    if (!ctx) return
    try {
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(660, now)
      osc.frequency.setValueAtTime(880, now + 0.18)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.55)
    } catch { /* audio indisponible */ }
  }, [getAudioCtx])

  const vibratePattern = useCallback(() => {
    try { navigator.vibrate?.([500, 200, 500, 200, 900]) } catch { /* indisponible */ }
  }, [])

  const startSiren = useCallback((alerte?: any) => {
    // L'état visuel est positionné AVANT tout audio : même si le navigateur
    // refuse le son, le bandeau rouge et les ondes restent affichés.
    setSireneActivee(true)
    if (alerte) setSosAlerte((prev) => prev ?? { ...alerte, type: 'verifiee' })
    vibratePattern()
    if (vibrationTimerRef.current === null) {
      vibrationTimerRef.current = window.setInterval(vibratePattern, 2600)
    }
    try {
      sirenChannelRef.current?.postMessage({ type: 'siren-start', alerte: alerte ?? null })
    } catch { /* broadcast indisponible */ }

    if (sirenNodesRef.current) return
    const ctx = getAudioCtx()
    if (!ctx) return
    if (ctx.state === 'running') setSirenAudioUnlocked(true)
    try {
      const osc = ctx.createOscillator()
      osc.type = 'square'
      osc.frequency.value = 640
      const lfo = ctx.createOscillator()
      lfo.type = 'sine'
      lfo.frequency.value = 1.7
      const lfoGain = ctx.createGain()
      lfoGain.gain.value = 260
      const gain = ctx.createGain()
      gain.gain.value = 0.06
      lfo.connect(lfoGain)
      lfoGain.connect(osc.frequency)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      lfo.start()
      sirenNodesRef.current = { osc, lfo, gain }
    } catch { /* audio indisponible, le visuel reste actif */ }
  }, [getAudioCtx, vibratePattern])

  const stopSiren = useCallback(() => {
    const nodes = sirenNodesRef.current
    const ctx = audioCtxRef.current
    if (!nodes) {
      setSireneActivee(false)
      return
    }
    try {
      if (ctx) {
        nodes.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04)
        nodes.osc.stop(ctx.currentTime + 0.3)
        nodes.lfo.stop(ctx.currentTime + 0.3)
      } else {
        nodes.osc.stop()
        nodes.lfo.stop()
      }
    } catch { /* déjà arrêté */ }
    sirenNodesRef.current = null
    if (vibrationTimerRef.current !== null) {
      window.clearInterval(vibrationTimerRef.current)
      vibrationTimerRef.current = null
    }
    setSireneActivee(false)
    try {
      navigator.vibrate?.(0)
      sirenChannelRef.current?.postMessage({ type: 'siren-stop' })
    } catch { /* vibration/broadcast indisponible */ }
  }, [])

  const couperSirene = useCallback(() => {
    stopSiren()
  }, [stopSiren])

  const dismissSosAlerte = useCallback(() => setSosAlerte(null), [])

  // Déverrouillage audio : les navigateurs suspendent un AudioContext tant que
// l'utilisateur n'a pas interagi avec la page. Sans ce premier geste, la
// sirène d'une alerte SOS ne se fait pas entendre sur un poste laissé ouvert.
  useEffect(() => {
    const deverrouiller = () => {
      const ctx = getAudioCtx()
      if (ctx?.state === 'running') setSirenAudioUnlocked(true)
    }
    const events = ['pointerdown', 'keydown', 'touchend'] as const
    events.forEach((event) => window.addEventListener(event, deverrouiller, { passive: true }))
    window.addEventListener('visibilitychange', deverrouiller)
    return () => {
      events.forEach((event) => window.removeEventListener(event, deverrouiller))
      window.removeEventListener('visibilitychange', deverrouiller)
    }
  }, [getAudioCtx])

  // Synchronisation entre onglets d'un même poste de secours.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('medisecours-sos')
    sirenChannelRef.current = channel
    channel.onmessage = (event: MessageEvent<any>) => {
      if (event.data?.type === 'siren-start') startSiren(event.data.alerte)
      if (event.data?.type === 'siren-stop') stopSiren()
    }
    return () => { channel.close(); sirenChannelRef.current = null }
  }, [startSiren, stopSiren])

  // Réhydratation : une page rouverte pendant une sirène active doit la jouer.
  useEffect(() => {
    if (sirenHydratedRef.current || !user?.id) return
    sirenHydratedRef.current = true
    void api.get('/api/sos/actives').then((response) => {
      const alertes = response.data?.alertes ?? []
      if (Array.isArray(alertes) && alertes.length > 0 && alertes[0].sireneActive) {
        startSiren(alertes[0])
      }
    }).catch(() => undefined)
  }, [user?.id, startSiren])

  // Arrêt propre de la sirène au démontage du provider.
  useEffect(() => {
    return () => {
      const nodes = sirenNodesRef.current
      if (nodes) {
        try {
          nodes.osc.stop()
          nodes.lfo.stop()
        } catch { /* déjà arrêté */ }
        sirenNodesRef.current = null
      }
      void audioCtxRef.current?.close().catch(() => undefined)
      audioCtxRef.current = null
    }
  }, [])

  const dispatchSos = useCallback((type: string, payload: any) => {
    sosHandlers.current.forEach((h) => {
      try {
        h(type, payload)
      } catch { /* un abonné en erreur ne doit pas casser la chaîne */ }
    })
  }, [])

  const rawId = useCallback((val: any) => {
    if (!val) return null
    if (typeof val === 'object') return val.id
    return val.split('/').pop()
  }, [])

  const markConversationAsRead = useCallback((convId: string): Promise<void> => {
    const normalizedId = String(convId)
    const pendingRequest = conversationReadRequests.current.get(normalizedId)
    if (pendingRequest) return pendingRequest

    setMsgItems((prev) => prev.filter((item) => (
      conversationIdFromHref(item.href) !== normalizedId
    )))
    setNotifications((prev) => prev.filter((item) => (
      item.type !== 'message' || conversationIdFromHref(item.href) !== normalizedId
    )))
    globalMutate(
      NOTIFICATIONS_KEY,
      (cache: any) => {
        if (!cache) return cache
        const items = extractMsgs(cache)
        const filtered = items.filter((notification: any) => (
          notification.type !== 'message_received'
          || conversationIdFromHref(notification.link) !== normalizedId
        ))
        if (Array.isArray(cache)) return filtered
        if (cache?.member) return { ...cache, member: filtered }
        if (cache?.['hydra:member']) return { ...cache, 'hydra:member': filtered }
        return cache
      },
      { revalidate: false },
    )

    // Corps JSON vide explicite : un PATCH sans corps est rejeté en 400.
    const request = api.patch(`/api/conversations/${normalizedId}/read`, {})
      .then((response) => {
        const markedCount = Number(response.data?.markedCount || 0)
        const notificationMarkedCount = Number(response.data?.notificationMarkedCount || 0)

        if (markedCount > 0) {
          globalMutate(
            UNREAD_MESSAGES_KEY,
            (data: any) => ({
              unreadCount: Math.max(0, Number(data?.unreadCount || 0) - markedCount),
            }),
            { revalidate: false },
          )
        }
        if (notificationMarkedCount > 0) {
          globalMutate(
            UNREAD_NOTIFICATIONS_KEY,
            (data: any) => ({
              unreadCount: Math.max(0, Number(data?.unreadCount || 0) - notificationMarkedCount),
            }),
            { revalidate: false },
          )
        }
      })
      .catch(() => {
        // La revalidation finale restaure la vérité serveur si la lecture échoue.
      })
      .finally(() => {
        conversationReadRequests.current.delete(normalizedId)
        globalMutate(UNREAD_MESSAGES_KEY); globalMutate(MESSAGING_COUNTERS_KEY)
        globalMutate(UNREAD_NOTIFICATIONS_KEY); globalMutate(MESSAGING_COUNTERS_KEY)
        globalMutate(NOTIFICATIONS_KEY)
        globalMutate(CONVERSATIONS_KEY)
      })

    conversationReadRequests.current.set(normalizedId, request)
    return request
  }, [])

  const activateConversation = useCallback((id: string | null) => {
    setActiveConversationId(id)
    if (id) {
      void markConversationAsRead(id)
    }
  }, [markConversationAsRead])

  // WebSocket listener - injecte chaque message reçu dans le cache SWR
  // L'injection utilise revalidate:false pour ne PAS écraser l'état optimiste
  // de la page chat (allLoadedMsgs géré par subscribeToMessages).
  // Le compteur unread est mis à jour immédiatement par l'événement WebSocket.
  useWebSocket(user?.id || '', token || '', {
    onConnected: () => {
      // Resynchronisation complète après (re)connexion : les messages,
      // discussions, compteurs et notifications manqués pendant la coupure
      // reviennent sans rechargement de page.
      globalMutate((key: unknown) => typeof key === 'string'
        && (key.startsWith('/api/messaging/conversations') || key.startsWith('/api/messaging/counters') || key.startsWith('/api/messages'))
      )
      globalMutate(UNREAD_NOTIFICATIONS_KEY); globalMutate(MESSAGING_COUNTERS_KEY)
      globalMutate(NOTIFICATIONS_KEY); globalMutate(UNREAD_MESSAGES_KEY)
      void api.get('/api/sos/actives').then((response) => {
        const alertes = response.data?.alertes ?? []
        if (Array.isArray(alertes) && alertes.some((a: any) => a.sireneActive)) {
          if (!sirenNodesRef.current) startSiren(alertes[0])
        } else if (sireneActivee && !sirenNodesRef.current) {
          stopSiren()
        }
      }).catch(() => undefined)
    },
    onNewMessage: (payload: any) => {
      const incomingMessageId = payload?.id ?? payload?.['@id']
      if (incomingMessageId && rawId(payload.expediteur) !== user?.id) {
        void api.post(`/api/messages/${Number(incomingMessageId)}/delivered`).catch(() => undefined)
      }
      const messageId = String(payload?.id ?? payload?.['@id'] ?? '')
      if (messageId && receivedMessageIds.current.has(messageId)) return
      if (messageId) {
        receivedMessageIds.current.add(messageId)
        if (receivedMessageIds.current.size > 500) {
          const oldest = receivedMessageIds.current.values().next().value
          if (oldest) receivedMessageIds.current.delete(oldest)
        }
      }

      // 1. Handlers enregistrés (page messages → ajout instantané dans allLoadedMsgs)
      messageHandlers.current.forEach((h) => h(payload))

      if (!payload || rawId(payload.expediteur) === user?.id) return

      // 2. Injection optimiste dans les caches SWR /api/messages* (sans re-fetch)
      //    revalidate:false → le message reste dans le cache même après clearAll
      //    EXCLUT les clés "conversation=" (gérées par la page chat via subscribeToMessages)
      //    pour éviter que le useEffect msgData ne surcharge allLoadedMsgs (race condition).
      globalMutate(
        (key: string) => typeof key === 'string' && key.startsWith('/api/messages') && key !== UNREAD_MESSAGES_KEY && !key.includes('conversation='),
        (cache: any) => {
          if (!cache) return cache
          if (Array.isArray(cache)) {
            if (cache.some((m: any) => String(m.id) === String(payload.id))) return cache
            return [payload, ...cache]
          }
          if (cache?.['hydra:member']) {
            if (cache['hydra:member'].some((m: any) => String(m.id) === String(payload.id))) return cache
            return { ...cache, 'hydra:member': [payload, ...cache['hydra:member']] }
          }
          return cache
        },
        { revalidate: false }
      )

      // 3. Sidebar conversations - revalide pour afficher le dernier message
      const convId = String(rawId(payload.conversation))
      globalMutate('/api/conversations', (cache: any) => {
        if (!cache || !convId) return cache
        const conversations = Array.isArray(cache) ? cache : cache?.['hydra:member'] || []
        const next = conversations.map((conversation: any) =>
          String(conversation.id) === convId
            ? { ...conversation, dernierMessage: payload, updatedAt: payload.createdAt }
            : conversation
        )
        next.sort((a: any, b: any) =>
          String(b.dernierMessage?.createdAt || b.updatedAt || '')
            .localeCompare(String(a.dernierMessage?.createdAt || a.updatedAt || ''))
        )
        return Array.isArray(cache) ? next : { ...cache, 'hydra:member': next }
      }, { revalidate: false })

      // 4. Une conversation visible est lue immédiatement, messages et
      //    notifications persistées compris.
      if (convId === activeConversationId) {
        void markConversationAsRead(convId)
        return
      }

      globalMutate(UNREAD_NOTIFICATIONS_KEY); globalMutate(MESSAGING_COUNTERS_KEY)
      globalMutate(NOTIFICATIONS_KEY)

      // 5. Compteur unread - revalidate:true pour sync serveur
      globalMutate(UNREAD_MESSAGES_KEY, (data: any) => {
        if (!data) return { unreadCount: 1 }
        return { unreadCount: data.unreadCount + 1 }
      }, { revalidate: false })
    },
    onMessageDelivered: (payload: any) => {
      messageHandlers.current.forEach((h) => h({ _type: 'message_delivered', ...payload }))
    },
    onMessageRead: (payload: any) => {
      messageHandlers.current.forEach((h) => h({ _type: 'message_read', ...payload }))
      // Revalide le compteur pour récupérer la vraie valeur serveur
      globalMutate(UNREAD_MESSAGES_KEY); globalMutate(MESSAGING_COUNTERS_KEY)
    },
    onConversationEvent: (event: string, payload: any) => {
      messageHandlers.current.forEach((h) => h({ _type: event, ...payload }))
      globalMutate((key: unknown) => typeof key === 'string' && (key.startsWith('/api/messages?') || key.includes('/messages?page=')))
    },
    onUserOnline: (payload: any) => {
      messageHandlers.current.forEach((h) => h({ _type: 'user_online', ...payload }))
      if (payload?.userId) {
        setOnlineUsers(prev => {
          const next = new Set(prev)
          next.add(String(payload.userId))
          return next
        })
      }
    },
    onUserOffline: (payload: any) => {
      messageHandlers.current.forEach((h) => h({ _type: 'user_offline', ...payload }))
      if (payload?.userId) {
        setOnlineUsers(prev => {
          const next = new Set(prev)
          next.delete(String(payload.userId))
          return next
        })
      }
    },
    onProfilePhotoChanged: (payload: any) => {
      // Dispatch aux abonnés (pages messages pour mettre à jour allUsers)
      profileChangeHandlers.current.forEach((h) => h(payload))
      // Revalide les conversations SWR pour récupérer le nouveau photoProfil
      globalMutate(CONVERSATIONS_KEY)
    },
    onLanguageChanged: (payload: any) => {
      if (payload?.locale === 'fr' || payload?.locale === 'en') {
        changeLanguage(payload.locale)
      }
    },
    // SOS temps réel (événements d'équipe : réservés aux postes de l'établissement)
    onSosCreee: (payload: any) => {
      setSosAlerte({ ...payload, type: 'creee' })
      playChime()
      dispatchSos('sos_creee', payload)
    },
    onSosVerifiee: (payload: any) => {
      setSosAlerte({ ...payload, type: 'verifiee' })
      if (payload?.sireneActive !== false) startSiren(payload)
      dispatchSos('sos_verifiee', payload)
    },
    onSosPriseEnCharge: (payload: any) => {
      stopSiren()
      setSosAlerte({ ...payload, type: 'prise_en_charge' })
      dispatchSos('sos_prise_en_charge', payload)
    },
    onSosCloturee: (payload: any) => {
      stopSiren()
      setSosAlerte(null)
      dispatchSos('sos_cloturee', payload)
    },
    // Relais : l'ancien poste coupe la sirène, le nouveau la réarme.
    onSosRelayee: (payload: any) => {
      stopSiren()
      setSosAlerte({ ...payload, type: 'relayee' })
      playChime()
      if (payload?.sireneActive !== false && payload?.relayee) {
        window.setTimeout(() => startSiren(payload), 250)
      }
      dispatchSos('sos_relayee', payload)
    },
    onSosSireneStop: (payload: any) => {
      stopSiren()
      dispatchSos('sos_sirene_stop', payload)
    },
    // Suivi demandeur/répondant : un bip signale les transitions importantes.
    onSosSuivi: (payload: any) => {
      const statut = String(payload?.statut ?? '')
      if (['VERIFIEE', 'EN_PRISE_EN_CHARGE', 'ADMISE'].includes(statut)) playChime()
      dispatchSos('sos_suivi', payload)
    },
    // Avancement de l'intervention : les tableaux de bord doivent se
    // rafraîchir dès que le répondant declare départ / arrivée / transport.
    onSosAvancement: (payload: any) => {
      dispatchSos('sos_avancement', payload)
    },
    // Centre de contrôle admin : réception seule, ni sirène ni bandeau.
    // Un poste d'administration surveille le réseau, il n'est pas l'équipe
    // de secours d'un établissement donné.
    onSosAdmin: (payload: any) => {
      dispatchSos('sos_admin', payload)
    },
    // Prise en charge temps réel : dossier, soins, pharmacie
    // Chaque action tracée au dossier (admission, constantes, notes,
    // documents signés, soins, pharmacie) revalide les listes concernées de
    // l'équipe et du patient, sans rechargement de page.
    onDossierUpdated: (payload: any) => {
      globalMutate((key: string) => typeof key === 'string' && (
        key.startsWith('/api/personnel/dossiers')
        || key.startsWith('/api/personnel/suivi')
        || key.startsWith('/api/personnel/documents')
        || key.startsWith('/api/personnel/imagerie')
        || key.startsWith('/api/personnel/maternite')
        || key.startsWith('/api/personnel/archives')
        || key.startsWith('/api/personnel/dashboard')
        || key.startsWith('/api/patient/dossiers')
      ))
      if (payload?.etablissementId) {
        globalMutate((key: string) => typeof key === 'string' && key.startsWith('/api/personnel/dashboard'))
      }
    },
    onSoinUpdated: (payload: any) => {
      globalMutate((key: string) => typeof key === 'string' && (
        key.startsWith('/api/personnel/soins')
        || key.startsWith('/api/personnel/suivi')
        || key.startsWith('/api/personnel/dashboard')
        || key.startsWith('/api/personnel/dossiers')
      ))
    },
    onPharmacieUpdated: (payload: any) => {
      globalMutate((key: string) => typeof key === 'string' && (
        key.startsWith('/api/personnel/pharmacie')
        || key.startsWith('/api/patient/ordonnances-pharmacie')
        || key.startsWith('/api/personnel/suivi')
        || key.startsWith('/api/personnel/dashboard')
        || key.startsWith('/api/patient/rappels')
        || key.startsWith('/api/patient/vaccinations')
      ))
    },
    // Rappels santé planifiés par app:send-rappels (CPN, CPON, vaccins) :
    // revalide le compteur de notifications et fait carillonner l'appareil.
    onRappelSante: (_payload: any) => {
      playChime()
      globalMutate(UNREAD_NOTIFICATIONS_KEY); globalMutate(MESSAGING_COUNTERS_KEY)
      globalMutate(NOTIFICATIONS_KEY)
      globalMutate((key: string) => typeof key === 'string'
        && (key.startsWith('/api/patient/rappels') || key.startsWith('/api/patient/vaccinations') || key.startsWith('/api/patient/maternite')))
    },
    // Chaque email envoyé par MediSecours+ est aussi enregistré dans la boîte
    // in-app (miroir) : on carillonne, le compteur et la liste se rafraîchissent
    // immédiatement, sans attendre le polling.
    onNotificationReceived: (_payload: { id?: string; type?: string; title?: string; body?: string; conversationId?: string | null }) => {
      // Les pages de discussion rafraîchissent conversation et messages dès
      // qu'une notification de messagerie arrive (groupe créé, membre ajouté…).
      messageHandlers.current.forEach((h) => h({ _type: 'notification', ..._payload }))
      playChime()
      globalMutate(UNREAD_NOTIFICATIONS_KEY); globalMutate(MESSAGING_COUNTERS_KEY)
      globalMutate(NOTIFICATIONS_KEY)
    },
  })

  // Dropdown notifications : fetch ON DEMAND au clic
  const openNotif = useCallback(async () => {
    if (notifOpen) { setNotifOpen(false); return }
    setNotifLoading(true)
    setNotifOpen(true)
    try {
      const response = await api.get(NOTIFICATIONS_KEY)
      const items: NotifItem[] = extractMsgs(response.data)
        .filter((notification) => (
          notification.type !== 'message_received' || !notification.readAt
        ))
        .map((notification) => notificationToItem(notification, user))
      items.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      setNotifications(items)
    } catch {
      setNotifications([])
    } finally {
      setNotifLoading(false)
    }
  }, [notifOpen, user])

  const closeNotif = useCallback(() => setNotifOpen(false), [])

  const dismissNotif = useCallback(async (id: string, href?: string, isEmail = false) => {
    const entityId = id.replace('notif-', '')
    const wasUnread = notifications.some((item) => item.id === id && item.unread)
    setNotifications((prev) => prev.map((item) => (
      item.id === id ? { ...item, unread: false } : item
    )))
    setNotifOpen(false)
    const marked = await markNotificationRead(Number(entityId))
    if (!marked && wasUnread) {
      setNotifications((prev) => prev.map((item) => (
        item.id === id ? { ...item, unread: true } : item
      )))
    }
    // Email : ouvrir dans la boîte mail réelle plutôt que dans l'application.
    if (isEmail) {
      const link = await openInMailbox(Number(entityId))
      if (!link) window.location.assign(href || '/notifications')
      return
    }
    if (href) router.push(href)
  }, [notifications, router])

  // Dropdown messages : fetch ON DEMAND au clic
  const openMsg = useCallback(async () => {
    if (msgOpen) { setMsgOpen(false); return }
    setMsgLoading(true)
    setMsgOpen(true)
    try {
      const res = await api.get('/api/messages?itemsPerPage=50&order[createdAt]=desc')
      const raw = extractMsgs(res.data)
      const items: NotifItem[] = []
      for (const m of raw) {
        if (rawId(m.expediteur) === user?.id) continue
        if (m.statut === 'LU') continue
        items.push(msgToItem(m, rawId, user))
      }
      items.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      setMsgItems(items)
    } catch { /* ignore */ }
    setMsgLoading(false)
  }, [msgOpen, user, rawId])

  const closeMsg = useCallback(() => setMsgOpen(false), [])

  const dismissMsg = useCallback(async (id: string, href?: string) => {
    const entityId = id.replace('msg-', '')
    setMsgItems((prev) => prev.filter((m) => m.id !== id))
    setMsgOpen(false)
    globalMutate(UNREAD_MESSAGES_KEY, (data: any) => {
      if (!data || data.unreadCount <= 0) return { unreadCount: 0 }
      return { unreadCount: data.unreadCount - 1 }
    }, { revalidate: false })
    try {
      await api.patch(`/api/messages/${entityId}/read`)
    } catch { /* best effort */ }
    if (href) router.push(href)
  }, [router])

  // Persiste la lecture globale, puis resynchronise les caches.
  const clearAllNotifications = useCallback(async () => {
    const previousNotifications = notifications
    setNotifications((current) => current.map((item) => ({ ...item, unread: false })))
    globalMutate(UNREAD_NOTIFICATIONS_KEY, { unreadCount: 0 }, false)

    try {
      await markAllNotificationsRead()
      globalMutate(NOTIFICATIONS_KEY)
    } catch (err) {
      console.error('[clearAllNotifications] Erreur:', err)
      setNotifications(previousNotifications)
      globalMutate(UNREAD_NOTIFICATIONS_KEY); globalMutate(MESSAGING_COUNTERS_KEY)
      globalMutate(NOTIFICATIONS_KEY)
    }
  }, [notifications])

  const notificationCount = notificationCountData?.unreadCount || 0

  // Badge sur l'icône de la PWA installée. iOS 16.4+ l'affiche dès que la
  // permission de notification est accordée ; Android gère son point seul.
  useEffect(() => {
    if (typeof navigator === 'undefined') return
    type BadgeNavigator = Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>
      clearAppBadge?: () => Promise<void>
    }
    const nav = navigator as BadgeNavigator
    try {
      const totalBadge = notificationCount + unreadMessagesCount
      if (totalBadge > 0 && typeof nav.setAppBadge === 'function') {
        void nav.setAppBadge(totalBadge).catch(() => undefined)
      } else if (totalBadge === 0 && typeof nav.clearAppBadge === 'function') {
        void nav.clearAppBadge().catch(() => undefined)
      }
    } catch {
      // API absente ou refusée : le badge reste facultatif.
    }
  }, [notificationCount, unreadMessagesCount])

  // Quand une notification Push arrive pendant que l'onglet est masqué, le
  // service worker prévient la page : on rafraîchit tous les compteurs au retour.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const controller = navigator.serviceWorker as ServiceWorkerContainer
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'messaging-counters-refresh') return
      globalMutate(MESSAGING_COUNTERS_KEY)
      globalMutate(UNREAD_MESSAGES_KEY)
      globalMutate(UNREAD_NOTIFICATIONS_KEY)
      globalMutate(NOTIFICATIONS_KEY)
    }
    controller.addEventListener('message', onMessage)
    return () => controller.removeEventListener('message', onMessage)
  }, [])

  const msgDisplayCount = msgItems.length

  const unlockSirenAudio = useCallback(() => {
    const ctx = getAudioCtx()
    if (ctx?.state === 'suspended') void ctx.resume().then(() => setSirenAudioUnlocked(true)).catch(() => undefined)
    else if (ctx?.state === 'running') setSirenAudioUnlocked(true)
  }, [getAudioCtx])

  const ctxValue = useMemo(() => ({
    notifications, notifLoading, unreadCount,
    consultationCount: openConsultationCount, pendingConsultationCount, notificationCount,
    openNotif, dismissNotif, clearAllNotifications, closeNotif, notifOpen,
    msgNotifications: msgItems, msgLoading, msgOpen, openMsg, dismissMsg, markConversationAsRead, closeMsg, msgDisplayCount,
    activeConversationId, setActiveConversationId: activateConversation, subscribeToMessages, subscribeToProfileChanges, onlineUsers,
    sosAlerte, sireneActivee, sirenAudioUnlocked, unlockSirenAudio, couperSirene, dismissSosAlerte, subscribeToSos,
  }), [
    notifications, notifLoading, unreadCount,
    openConsultationCount, pendingConsultationCount, notificationCount,
    openNotif, dismissNotif, clearAllNotifications, closeNotif, notifOpen,
    msgItems, msgLoading, msgOpen, openMsg, dismissMsg, markConversationAsRead, closeMsg, msgDisplayCount,
    activeConversationId, activateConversation, subscribeToMessages, subscribeToProfileChanges, onlineUsers,
    sosAlerte, sireneActivee, couperSirene, dismissSosAlerte, subscribeToSos,
  ])

  return (
    <NotificationCtx.Provider value={ctxValue}>
      {children}
      {user ? <PushPermissionGate /> : null}
      <SosSireneBanner
        alerte={sosAlerte}
        sireneActivee={sireneActivee}
        couperSirene={couperSirene}
        audioUnlocked={sirenAudioUnlocked}
        onUnlockAudio={unlockSirenAudio}
        dismiss={dismissSosAlerte}
      />
    </NotificationCtx.Provider>
  )
}

export function useNotification() {
  return useContext(NotificationCtx)
}
