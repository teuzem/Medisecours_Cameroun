'use client'

import WhatsAppChat from '@/components/messages/WhatsAppChat'
import { useToast } from '@/components/ui/Toast'

export default function MedecinMessagesPage() {
  const toast = useToast()
  return (
    <main style={{ padding: '16px', height: 'calc(100vh - 4.5rem)', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <WhatsAppChat
        role="medecin"
        notify={(message, kind) => kind === 'error' ? toast.error(message) : toast.success(message)}
      />
    </main>
  )
}
