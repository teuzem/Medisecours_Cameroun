'use client'

import { useEffect, useRef, useCallback, useSyncExternalStore, useState } from 'react'
import type { PersonnelActiviteEvent } from '@/lib/personnelActivity'
import { changeLanguage, type AppLocale } from '../i18n'
import { mutate as globalMutate } from 'swr'

function resolveWebSocketUrl(configuredUrl?: string): string {
  if (configuredUrl) {
    try {
      const url = new URL(configuredUrl)
      if (url.pathname === '/' || url.pathname === '') {
        url.pathname = '/ws'
      }
      return url.toString()
    } catch {
      return configuredUrl
    }
  }
  if (typeof window !== 'undefined') {
    const { protocol, hostname, host } = window.location
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return 'ws://127.0.0.1:8081/ws'
    }
    const scheme = protocol === 'https:' ? 'wss:' : 'ws:'
    return `${scheme}//${host}/ws`
  }
  return 'ws://127.0.0.1:8081/ws'
}

const WS_URL = resolveWebSocketUrl(process.env.NEXT_PUBLIC_WS_URL)
const MAX_BACKOFF = 30000
const PING_INTERVAL = 30000
const PONG_TIMEOUT = 10000

const connectedSockets = new Set<WebSocket>()
const wsStatusListeners = new Set<() => void>()
let wsConnected = false

export function broadcastLanguageChange(locale: string) {
  if (locale !== 'fr' && locale !== 'en') return

  for (const ws of connectedSockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'language_change', locale }))
      break
    }
  }
}

function emitWsStatus() {
  for (const listener of wsStatusListeners) listener()
}

function subscribeWsStatus(listener: () => void) {
  wsStatusListeners.add(listener)
  return () => {
    wsStatusListeners.delete(listener)
  }
}

export function useWsStatus(): boolean {
  return useSyncExternalStore(subscribeWsStatus, () => wsConnected, () => false)
}

export function useWebSocket(userId: string, token: string | null, handlers: {
  onPersonnelActivite?: (data: PersonnelActiviteEvent) => void
  onEtablissementAnnonce?: (data: { centreId?: number; annonceId?: number; action?: string }) => void
  onEtablissementPublication?: (data: { centreId?: number; publicationId?: number; action?: string }) => void
  /** Also called after reconnection, once authentication has succeeded. */
  onConnected?: () => void
  onNewMessage?: (msg: any) => void
  onMessageDelivered?: (msg: any) => void
  onMessageRead?: (msg: any) => void
  onConversationEvent?: (event: string, data: any) => void
  onUserOnline?: (data: any) => void
  onUserOffline?: (data: any) => void
  onConsultationCreated?: (data: any) => void
  onConsultationAccepted?: (data: any) => void
  onConsultationClosed?: (data: any) => void
  onConsultationArrived?: (data: any) => void
  onConsultationHospitalisee?: (data: any) => void
  onConsultationCancelled?: (data: any) => void
  onProfilePhotoChanged?: (data: any) => void
  onLanguageChanged?: (data: any) => void
  onSosCreee?: (data: any) => void
  onSosVerifiee?: (data: any) => void
  onSosPriseEnCharge?: (data: any) => void
  onSosCloturee?: (data: any) => void
  onSosRelayee?: (data: any) => void
  onSosSireneStop?: (data: any) => void
  onSosSuivi?: (data: any) => void
  onSosAvancement?: (data: any) => void
  /** Canal du centre de contrôle admin : jamais de sirène, juste un rafraîchissement. */
  onSosAdmin?: (data: any) => void
  onDossierUpdated?: (data: any) => void
  onSoinUpdated?: (data: any) => void
  onPharmacieUpdated?: (data: any) => void
  onRappelSante?: (data: any) => void
  /** Email miroir enregistré dans la boîte de l'utilisateur : met à jour le compteur sans attendre le polling. */
  onNotificationReceived?: (data: { id?: string; type?: string; title?: string; body?: string }) => void
  /** Nouvelle connexion détectée sur le compte : rafraîchir la liste des appareils. */
  onDeviceConnected?: (data: { at?: string; device?: string; city?: string | null; country?: string | null; newDevice?: boolean }) => void
}, role?: string) {
  const [connectedSession, setConnectedSession] = useState<string | null>(null)
  const session = JSON.stringify([userId, token])
  const wsRef = useRef<WebSocket | null>(null)
  const attemptRef = useRef(0)
  const handlersRef = useRef(handlers)
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const pongTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const authenticatedRef = useRef(false)

  useEffect(() => {
    handlersRef.current = handlers
  }, [handlers])

  const clearTimers = useCallback(() => {
    if (pingIntervalRef.current) { clearInterval(pingIntervalRef.current); pingIntervalRef.current = null }
    if (pongTimeoutRef.current) { clearTimeout(pongTimeoutRef.current); pongTimeoutRef.current = null }
  }, [])

  const startPing = useCallback((ws: WebSocket) => {
    clearTimers()
    pingIntervalRef.current = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' }))
        pongTimeoutRef.current = setTimeout(() => {
          ws.close()
        }, PONG_TIMEOUT)
      }
    }, PING_INTERVAL)
  }, [clearTimers])

  const handlePong = useCallback(() => {
    if (pongTimeoutRef.current) { clearTimeout(pongTimeoutRef.current); pongTimeoutRef.current = null }
  }, [])

  const subscribe = useCallback((_conversationId: string) => {}, [])
  const unsubscribe = useCallback((_conversationId: string) => {}, [])

  useEffect(() => {
    if (!userId || !token) return

    let disposed = false
    attemptRef.current = 0
    authenticatedRef.current = false
    clearTimers()

    const connect = () => {
      if (disposed) return

      const ws = new WebSocket(WS_URL)
      wsRef.current = ws

      ws.onopen = () => {
        if (disposed) {
          ws.close()
          return
        }
        attemptRef.current = 0
        ws.send(JSON.stringify({ type: 'auth', token }))
      }

      ws.onmessage = (event) => {
        if (disposed) return
        try {
          const parsed = JSON.parse(event.data)

          // Auth handshake
          if (parsed.type === 'auth_ok') {
            authenticatedRef.current = true
            connectedSockets.add(ws)
            wsConnected = true
            emitWsStatus()
            startPing(ws)
            setConnectedSession(session)
            handlersRef.current.onConnected?.()
            return
          }

          if (parsed.type === 'error') {
            // Auth rejected - close and do not retry (bad token)
            ws.close(4003, parsed.message)
            return
          }

          if (parsed.type === 'pong') { handlePong(); return }

          const { event: evt, payload } = parsed
          const h = handlersRef.current
          if (evt === 'personnel_activite' && typeof payload?.personnelId === 'string'
            && Number.isSafeInteger(payload?.publicationId) && typeof payload?.action === 'string') {
            h.onPersonnelActivite?.(payload)
          }
          if (evt === 'etablissement_annonce' && h.onEtablissementAnnonce) {
            h.onEtablissementAnnonce(payload)
          }
          if (evt === 'etablissement_publication' && h.onEtablissementPublication) {
            h.onEtablissementPublication(payload)
          }
          if (evt === 'new_message' && h.onNewMessage) h.onNewMessage(payload)
          if (evt === 'message_delivered' && h.onMessageDelivered) h.onMessageDelivered(payload)
          if (evt === 'message_read' && h.onMessageRead) h.onMessageRead(payload)
          // Événements de conversation génériques : appels (signal + fin),
          // saisie, réactions, épingles, modifications, suppressions, votes.
          // Sans ce relais, l'appel entrant ne sonnait jamais et la saisie
          // au clavier de l'interlocuteur n'apparaissait pas.
          if (evt === 'message.reaction' || evt === 'message.pinned' || evt === 'message.unpinned'
            || evt === 'message.edited' || evt === 'message.deleted' || evt === 'message.document_replaced'
            || evt === 'call.signal' || evt === 'call.ended' || evt === 'typing'
            || evt === 'conversation.ephemeral' || evt === 'conversation.updated' || evt === 'event.updated'
            || evt === 'view_once.opened'
            || evt === 'poll.updated' || evt === 'poll_voted') {
            h.onConversationEvent?.(evt, payload)
          }
          if (evt === 'user_online' && h.onUserOnline) h.onUserOnline(payload)
          if (evt === 'user_offline' && h.onUserOffline) h.onUserOffline(payload)
          if (evt === 'consultation_created' && h.onConsultationCreated) h.onConsultationCreated(payload)
          if (evt === 'consultation_accepted' && h.onConsultationAccepted) h.onConsultationAccepted(payload)
          if (evt === 'consultation_closed' && h.onConsultationClosed) h.onConsultationClosed(payload)
          if (evt === 'consultation_arrived') {
            if (h.onConsultationArrived) h.onConsultationArrived(payload)
            else h.onConsultationAccepted?.(payload)
          }
          if (evt === 'consultation_hospitalisee') {
            if (h.onConsultationHospitalisee) h.onConsultationHospitalisee(payload)
            else h.onConsultationClosed?.(payload)
          }
          if (evt === 'consultation_cancelled') {
            if (h.onConsultationCancelled) h.onConsultationCancelled(payload)
            else h.onConsultationClosed?.(payload)
          }
          if (evt === 'profile_photo_changed' && h.onProfilePhotoChanged) h.onProfilePhotoChanged(payload)
          if (evt === 'sos_creee' && h.onSosCreee) h.onSosCreee(payload)
          if (evt === 'sos_verifiee' && h.onSosVerifiee) h.onSosVerifiee(payload)
          if (evt === 'sos_prise_en_charge' && h.onSosPriseEnCharge) h.onSosPriseEnCharge(payload)
          if (evt === 'sos_cloturee' && h.onSosCloturee) h.onSosCloturee(payload)
          if (evt === 'sos_relayee' && h.onSosRelayee) h.onSosRelayee(payload)
          if (evt === 'sos_sirene_stop' && h.onSosSireneStop) h.onSosSireneStop(payload)
          if (evt === 'sos_suivi' && h.onSosSuivi) h.onSosSuivi(payload)
          if (evt === 'sos_avancement' && h.onSosAvancement) h.onSosAvancement(payload)
          if (evt === 'sos_admin' && h.onSosAdmin) h.onSosAdmin(payload)
          if (evt === 'dossier_mis_a_jour' && h.onDossierUpdated) h.onDossierUpdated(payload)
          if (evt === 'soin_mis_a_jour' && h.onSoinUpdated) h.onSoinUpdated(payload)
          if (evt === 'pharmacie_mise_a_jour' && h.onPharmacieUpdated) h.onPharmacieUpdated(payload)
          if (evt === 'rappel_sante' && h.onRappelSante) h.onRappelSante(payload)
          if (evt === 'notification' && h.onNotificationReceived) h.onNotificationReceived(payload)
          if (evt === 'device_connected' && h.onDeviceConnected) h.onDeviceConnected(payload)
          if (evt === 'language_changed') {
            const locale = payload?.locale
            if (locale === 'fr' || locale === 'en') {
              changeLanguage(locale as AppLocale)
              void globalMutate(() => true)
            }
            if (h.onLanguageChanged) h.onLanguageChanged(payload)
          }
        } catch { /* ignore */ }
      }

      ws.onclose = (event) => {
        if (disposed) return
        setConnectedSession(null)
        clearTimers()
        if (connectedSockets.delete(ws) && connectedSockets.size === 0) {
          wsConnected = false
          emitWsStatus()
        }
        authenticatedRef.current = false
        if (disposed) return
        // Do not retry if auth failed (code 4003)
        if (event.code === 4003) return
        const backoff = Math.min(1000 * Math.pow(2, attemptRef.current), MAX_BACKOFF)
        attemptRef.current++
        setTimeout(() => {
          if (!disposed) connect()
        }, backoff)
      }
    }

    connect()

    return () => {
      disposed = true
      clearTimers()
      const ws = wsRef.current
      if (ws && connectedSockets.delete(ws) && connectedSockets.size === 0) {
        wsConnected = false
        emitWsStatus()
      }
      ws?.close()
      wsRef.current = null
    }
  }, [userId, token, session, startPing, handlePong, clearTimers])

  return { subscribe, unsubscribe, isConnected: Boolean(token) && connectedSession === session }
}
