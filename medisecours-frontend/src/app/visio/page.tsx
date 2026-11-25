'use client'

/** Rejoint une salle d'appel partagée dans une conversation. */

import { Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import CallModal from '@/components/messages/CallModal'

function VisioRoom() {
  const params = useSearchParams()
  const router = useRouter()
  const { user } = useAuth()
  const room = params.get('room')
  const kind = params.get('kind') === 'VIDEO' ? 'VIDEO' : 'AUDIO'
  const conv = params.get('conv')

  if (!room) {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0b1a33', color: '#fff', fontFamily: 'inherit' }}>
        Ce lien d’appel est invalide.
      </div>
    )
  }

  return (
    <CallModal
      roomName={room}
      displayName={`${user?.prenom ?? ''} ${user?.nom ?? ''}`.trim() || 'MediSecours+'}
      email={user?.email ?? undefined}
      kind={kind}
      onEnded={() => { if (conv) router.push(`/messages?conversation=${conv}`); else router.push('/messages') }}
    />
  )
}

export default function VisioPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100dvh', background: '#0b1a33' }} />}>
      <VisioRoom />
    </Suspense>
  )
}
