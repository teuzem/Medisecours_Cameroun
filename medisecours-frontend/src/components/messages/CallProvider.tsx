'use client'

/** Gestion globale des appels : émission, réception, sonnerie et fin. */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useNotification } from '@/contexts/NotificationContext'
import api from '@/api/axios'
import CallModal from './CallModal'
import IncomingCallModal from './IncomingCallModal'

export type CallKind = 'AUDIO' | 'VIDEO'
type CallState = {
  callId: number
  roomName: string
  kind: CallKind
  conversationId: number
  caller: { id?: string; prenom?: string; nom?: string; photoProfil?: string | null } | null
}

type CallsContext = {
  startCall: (conversationId: number, kind: CallKind) => Promise<void>
  activeCall: CallState | null
}

const Ctx = createContext<CallsContext>(null!)
export const useCalls = () => useContext(Ctx)

export default function CallProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const { subscribeToMessages } = useNotification()
  const meId = String(user?.id ?? '')
  const [active, setActive] = useState<CallState | null>(null)
  const [incoming, setIncoming] = useState<CallState | null>(null)

  const startCall = useCallback(async (conversationId: number, kind: CallKind) => {
    try {
      const response = await api.post('/api/calls', { conversationId, kind })
      const call = response.data.call
      setActive({
        callId: call.id,
        roomName: call.roomName,
        kind: call.kind,
        conversationId,
        caller: user,
      })
    } catch {
      /* l'échec est silencieux, l'historique reste disponible dans la conversation */
    }
  }, [user])

  const answer = useCallback(async () => {
    if (!incoming) return
    try {
      await api.post(`/api/calls/${incoming.callId}/accept`)
      setActive(incoming)
      setIncoming(null)
    } catch { setIncoming(null) }
  }, [incoming])

  const decline = useCallback(async () => {
    if (!incoming) return
    try { await api.post(`/api/calls/${incoming.callId}/decline`) } catch { /* ignore */ }
    setIncoming(null)
  }, [incoming])

  const hangup = useCallback(async (seconds: number) => {
    if (!active) return
    try { await api.post(`/api/calls/${active.callId}/end`) } catch { /* ignore */ }
    if (seconds > 0 && active.conversationId) {
      window.dispatchEvent(new CustomEvent('medisecours-call-ended', { detail: { conversationId: active.conversationId } }))
    }
    setActive(null)
  }, [active])

  useEffect(() => subscribeToMessages((p: any) => {
    if (p?._type === 'call.signal') {
      if (p.kind === 'offer' && String(p.fromUserId ?? '') !== meId && p.roomName) {
        void api.get('/api/messaging/conversations').then((r) => {
          const items = r.data.items ?? []
          const conv = items.find((c: any) => String(c.id) === String(p.conversationId))
          const caller = (conv?.participants ?? []).find((x: any) => String(x.id) === String(p.fromUserId))
          setIncoming({
            callId: Number(p.callId), roomName: String(p.roomName), kind: p.kind === 'VIDEO' ? 'VIDEO' : 'AUDIO',
            conversationId: Number(p.conversationId), caller: caller ?? null,
          })
        }).catch(() => {})
      }
      if (p.kind === 'answer' && p.roomName) {
        setActive((a) => a ? { ...a, roomName: String(p.roomName) } : a)
      }
      if (p.kind === 'hangup') { setActive(null); setIncoming(null) }
    }
    if (p?._type === 'call.ended') { setActive(null); setIncoming(null) }
  }), [meId, subscribeToMessages])

  const value = useMemo(() => ({ startCall, activeCall: active }), [startCall, active])

  return (
    <Ctx.Provider value={value}>
      {children}
      {active && (
        <CallModal roomName={active.roomName} displayName={`${user?.prenom ?? ''} ${user?.nom ?? ''}`.trim() || 'MediSecours+'}
          email={user?.email ?? undefined} kind={active.kind} onEnded={hangup} />
      )}
      {incoming && <IncomingCallModal caller={incoming.caller} kind={incoming.kind} onAnswer={answer} onDecline={decline} />}
    </Ctx.Provider>
  )
}
