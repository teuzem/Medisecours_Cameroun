'use client'

import WhatsAppChat from '@/components/messages/WhatsAppChat'
import { useToast } from '@/components/ui/Toast'
import { useAuth } from '@/hooks/useAuth'

/**
 * Messagerie unifiée. Le composant détermine le rôle depuis la session et
 * l'API impose les participants à partir du contexte de soin réel.
 */
export default function MessagesPage() {
  const toast = useToast()
  const { isMedecin, isPersonnel, isAdmin, isEtablissement } = useAuth()
  const role = isMedecin ? 'medecin' : isPersonnel ? 'personnel' : (isAdmin || isEtablissement) ? 'admin' : 'patient'

  return (
    <main style={{ padding: '16px', height: 'calc(100vh - 4.5rem)', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <WhatsAppChat
        role={role}
        notify={(message, kind) => kind === 'error' ? toast.error(message) : toast.success(message)}
      />
    </main>
  )
}
