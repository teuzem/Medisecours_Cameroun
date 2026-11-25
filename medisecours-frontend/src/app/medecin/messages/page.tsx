'use client'

import WhatsAppChat from '@/components/messages/WhatsAppChat'
import { useToast } from '@/components/ui/Toast'

export default function MedecinMessagesPage() {
  const toast = useToast()
  return (
    <main style={{ width: '100%', height: '100dvh', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <WhatsAppChat
        role="medecin"
        notify={(message, kind) => kind === 'error' ? toast.error(message) : toast.success(message)}
      />
    </main>
  )
}
