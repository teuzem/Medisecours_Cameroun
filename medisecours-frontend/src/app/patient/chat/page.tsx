'use client'

import WhatsAppChat from '@/components/messages/WhatsAppChat'
import { useToast } from '@/components/ui/Toast'

export default function PatientChatPage() {
  const toast = useToast()
  return (
    <main style={{ padding: '16px', height: 'calc(100vh - 4.5rem)' }}>
      <WhatsAppChat
        role="patient"
        notify={(message, kind) => kind === 'error' ? toast.error(message) : toast.success(message)}
      />
    </main>
  )
}
