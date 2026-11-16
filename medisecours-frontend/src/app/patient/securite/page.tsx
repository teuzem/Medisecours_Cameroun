import type { Metadata } from 'next'
import SecurityCenter from '@/components/security/SecurityCenter'

export const metadata: Metadata = {
  title: 'Sécurité',
  robots: { index: false, follow: false },
}

export default function PatientSecurityPage() {
  return <SecurityCenter backHref="/patient" />
}
