'use client'

/** Gestion globale des appels : émission, réception, sonnerie et fin. */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { useNotification } from '@/contexts/NotificationContext'
import { useToast } from '@/components/ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import api from '@/api/axios'
import CallModal from './CallModal'
import IncomingCallModal from './IncomingCallModal'
import { installAudioUnlock, stopRingtone } from './callSounds'

export type CallKind = 'AUDIO' | 'VIDEO'
type PeerInfo = { id?: string; prenom?: string; nom?: string; photoProfil?: string | null; displayName?: string } | null
type CallState = {
  callId: number
  roomName: string
  kind: CallKind
  conversationId: number
  caller: { id?: string; prenom?: string; nom?: string; photoProfil?: string | null } | null
  /** Interlocuteur affiché sur l'écran d'appel (nom et photo). */
  peer?: PeerInfo
  /** Titre affiché pour un appel de groupe ou de communauté. */
  peerTitle?: string | null
  /** Appel sortant en attente de réponse : sonnerie sortante + vibration. */
  ringing?: boolean
}

/** Extrait l'interlocuteur à afficher depuis une conversation sérialisée. */
function pickPeer(conversation: any, meId: string): { peer: PeerInfo; peerTitle: string | null } {
  if (!conversation) return { peer: null, peerTitle: null }
  const participants: any[] = Array.isArray(conversation.participants) ? conversation.participants : []
  const others = participants.filter((p: any) => String(p.id ?? '') !== meId)
  const isGroup = conversation.type === 'GROUPE' || conversation.type === 'COMMUNAUTE'
  if (isGroup) {
    return { peer: null, peerTitle: String(conversation.titre ?? '') || null }
  }
  return { peer: others[0] ?? null, peerTitle: null }
}

type CallsContext = {
  /** Démarre un appel dans une conversation existante. */
  startCall: (conversationId: number, kind: CallKind, peerHint?: { peer?: PeerInfo; peerTitle?: string | null }) => Promise<boolean>
  /** Crée ou retrouve la conversation d'un utilisateur puis l'appelle. */
  callUser: (userId: string, kind: CallKind) => Promise<boolean>
  activeCall: CallState | null
}

// Valeur par défaut neutre : un composant hors provider ne doit jamais
// planter ni laisser un bouton d'appel sans effet ni message.
const Ctx = createContext<CallsContext>({
  startCall: async () => false,
  callUser: async () => false,
  activeCall: null,
})
export const useCalls = () => useContext(Ctx)

const RING_TIMEOUT_MS = 45_000

export default function CallProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const { t } = useTranslation()
  const toast = useToast()
  const { subscribeToMessages } = useNotification()
  const meId = String(user?.id ?? '')
  const [active, setActive] = useState<CallState | null>(null)
  const [incoming, setIncoming] = useState<CallState | null>(null)
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeRef = useRef<CallState | null>(null)
  const incomingRef = useRef<CallState | null>(null)
  useEffect(() => { activeRef.current = active }, [active])
  useEffect(() => { incomingRef.current = incoming }, [incoming])

  useEffect(() => { installAudioUnlock() }, [])

  const clearRingTimer = useCallback(() => {
    if (ringTimerRef.current) { clearTimeout(ringTimerRef.current); ringTimerRef.current = null }
  }, [])

  const endActiveLocally = useCallback((notifyEnd = false) => {
    clearRingTimer()
    const currentCall = activeRef.current
    setActive(null)
    if (notifyEnd && currentCall) {
      void api.post(`/api/calls/${currentCall.callId}/end`).catch(() => {})
      stopRingtone()
    }
  }, [clearRingTimer])

  const startCall = useCallback(async (conversationId: number, kind: CallKind, peerHint?: { peer?: PeerInfo; peerTitle?: string | null }): Promise<boolean> => {
    const fallback = t('messaging.callUnavailable', 'Appel indisponible.')
    if (!conversationId || Number.isNaN(conversationId)) {
      toast.error(fallback)
      return false
    }
    if (activeRef.current || incomingRef.current) {
      toast.error(t('messaging.callBusy', 'Un appel est déjà en cours.'))
      return false
    }
    try {
      const response = await api.post('/api/calls', { conversationId, kind })
      const call = response.data.call
      if (!call?.id || !call?.roomName) {
        toast.error(fallback)
        return false
      }
      const state: CallState = {
        callId: call.id,
        roomName: call.roomName,
        kind: call.kind === 'VIDEO' ? 'VIDEO' : 'AUDIO',
        conversationId,
        caller: user,
        peer: peerHint?.peer ?? null,
        peerTitle: peerHint?.peerTitle ?? null,
        ringing: true,
      }
      setActive(state)
      activeRef.current = state
      // Enrichissement différé : nom et photo de l'interlocuteur sur l'écran
      // d'appel, sans retarder ni la sonnerie ni l'ouverture de la salle.
      if (!peerHint?.peer && !peerHint?.peerTitle) {
        void api.get('/api/messaging/conversations').then((r) => {
          const items = r.data.items ?? []
          const conv = items.find((c: any) => String(c.id) === String(conversationId))
          if (!conv || activeRef.current?.callId !== state.callId) return
          const picked = pickPeer(conv, String(user?.id ?? ''))
          setActive((a) => (a?.callId === state.callId ? { ...a, peer: picked.peer, peerTitle: picked.peerTitle } : a))
        }).catch(() => { /* l'écran d'appel reste utilisable sans photo */ })
      }
      // Sans réponse après 45 s : fin d'appel propre, comme WhatsApp.
      clearRingTimer()
      ringTimerRef.current = setTimeout(() => {
        if (activeRef.current?.callId === state.callId) endActiveLocally(true)
      }, RING_TIMEOUT_MS)
      return true
    } catch (error) {
      toast.error(apiErrorMessage(error, fallback))
      return false
    }
  }, [t, toast, user, clearRingTimer, endActiveLocally])

  const callUser = useCallback(async (userId: string, kind: CallKind): Promise<boolean> => {
    const fallback = t('messaging.callUnavailable', 'Appel indisponible.')
    const targetId = String(userId ?? '').trim()
    if (!targetId || targetId === meId) {
      toast.error(fallback)
      return false
    }
    try {
      const response = await api.post('/api/messaging/direct', { userId: targetId })
      const conversation = response.data.conversation
      if (!conversation?.id) {
        toast.error(fallback)
        return false
      }
      const picked = pickPeer(conversation, meId)
      return await startCall(Number(conversation.id), kind, picked)
    } catch (error) {
      toast.error(apiErrorMessage(error, fallback))
      return false
    }
  }, [startCall, t, toast, meId])

  const answer = useCallback(async () => {
    const call = incomingRef.current
    if (!call) return
    try {
      await api.post(`/api/calls/${call.callId}/accept`)
      setIncoming(null)
      incomingRef.current = null
      setActive({ ...call, peer: call.caller, ringing: false })
      activeRef.current = { ...call, peer: call.caller, ringing: false }
    } catch (error) {
      toast.error(apiErrorMessage(error, t('messaging.callUnavailable', 'Appel indisponible.')))
      setIncoming(null)
      incomingRef.current = null
      stopRingtone()
    }
  }, [t, toast])

  const decline = useCallback(async () => {
    const call = incomingRef.current
    if (!call) return
    setIncoming(null)
    incomingRef.current = null
    stopRingtone()
    try { await api.post(`/api/calls/${call.callId}/decline`) } catch { /* ignore */ }
  }, [])

  const hangup = useCallback(async (seconds: number) => {
    const currentCall = activeRef.current
    clearRingTimer()
    if (!currentCall) return
    try { await api.post(`/api/calls/${currentCall.callId}/end`) } catch { /* ignore */ }
    if (seconds > 0 && currentCall.conversationId) {
      window.dispatchEvent(new CustomEvent('medisecours-call-ended', { detail: { conversationId: currentCall.conversationId } }))
    }
    setActive(null)
    activeRef.current = null
  }, [clearRingTimer])

  useEffect(() => subscribeToMessages((p: any) => {
    if (p?._type === 'call.signal') {
      const callMode: CallKind = p.callMode === 'VIDEO' || p.kind === 'VIDEO' ? 'VIDEO' : 'AUDIO'
      // Offre entrante : « kind: offer » (signalisation) ou, en repli, un
      // payload portant le nom de l'appelant sans être une réponse.
      const isOffer = p.kind === 'offer' || (!!p.callerName && p.kind !== 'answer')
      if (isOffer && String(p.fromUserId ?? '') !== meId && p.roomName) {
        const callId = Number(p.callId)
        if (activeRef.current?.callId === callId || incomingRef.current?.callId === callId) return
        const state: CallState = {
          callId,
          roomName: String(p.roomName),
          kind: callMode,
          conversationId: Number(p.conversationId),
          caller: p.callerName
            ? { id: String(p.fromUserId ?? ''), prenom: String(p.callerName).split(' ')[0] ?? '', nom: String(p.callerName).split(' ').slice(1).join(' '), photoProfil: p.callerPhotoProfil ?? null }
            : null,
        }
        // Affichage immédiat (la sonnerie ne doit pas attendre un aller-retour
        // API), puis enrichissement avec le participant de la conversation.
        setIncoming(state)
        incomingRef.current = state
        void api.get('/api/messaging/conversations').then((r) => {
          const items = r.data.items ?? []
          const conv = items.find((c: any) => String(c.id) === String(p.conversationId))
          const caller = (conv?.participants ?? []).find((x: any) => String(x.id) === String(p.fromUserId))
          if (caller && incomingRef.current?.callId === callId) {
            setIncoming((cur) => (cur?.callId === callId ? { ...cur, caller } : cur))
          }
        }).catch(() => { /* l'appel entrant sonne déjà avec les données de signalisation */ })
      }
      if (p.kind === 'answer' && p.roomName) {
        clearRingTimer()
        stopRingtone()
        setActive((a) => a ? { ...a, roomName: String(p.roomName), ringing: false } : a)
      }
      if (p.kind === 'decline') {
        // Appel de groupe refusé par un participant : arrête la sonnerie sortante.
        clearRingTimer()
        stopRingtone()
        setActive(null)
        activeRef.current = null
      }
      if (p.kind === 'hangup') { clearRingTimer(); setActive(null); setIncoming(null); activeRef.current = null; incomingRef.current = null }
    }
    if (p?._type === 'call.ended') {
      clearRingTimer()
      stopRingtone()
      setActive(null); setIncoming(null)
      activeRef.current = null; incomingRef.current = null
    }
  }), [meId, subscribeToMessages, clearRingTimer])

  const value = useMemo(() => ({ startCall, callUser, activeCall: active }), [startCall, callUser, active])

  return (
    <Ctx.Provider value={value}>
      {children}
      {active && (
        <CallModal roomName={active.roomName} displayName={`${user?.prenom ?? ''} ${user?.nom ?? ''}`.trim() || 'MediSecours+'}
          email={user?.email ?? undefined} kind={active.kind} ringing={Boolean(active.ringing)}
          peer={active.peer ?? null} peerTitle={active.peerTitle ?? null} onEnded={hangup} />
      )}
      {incoming && <IncomingCallModal caller={incoming.caller} kind={incoming.kind} onAnswer={answer} onDecline={decline} />}
    </Ctx.Provider>
  )
}
