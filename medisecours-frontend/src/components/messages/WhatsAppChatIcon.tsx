'use client'

/** Logo WhatsApp officiel importé depuis /brand/whatsapp.svg. */

export default function WhatsAppChatIcon({ size = 24, className }: { size?: number; className?: string }) {
  return <img src="/brand/whatsapp.svg" width={size} height={size} alt="WhatsApp" className={className} aria-hidden="true" />
}
