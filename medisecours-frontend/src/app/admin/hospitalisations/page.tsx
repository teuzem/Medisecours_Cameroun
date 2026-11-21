'use client'

import HospitalisationsWorkspace from '@/components/hospitalisations/HospitalisationsWorkspace'

export default function AdminHospitalisationsPage() {
  return (
    <div className="px-4 py-6 lg:px-8">
      <HospitalisationsWorkspace scope="admin" backHref="/admin" />
    </div>
  )
}
