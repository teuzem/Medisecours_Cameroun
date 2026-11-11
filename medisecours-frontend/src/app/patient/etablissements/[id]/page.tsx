import { redirect } from 'next/navigation'

/** Legacy patient route: the public establishment page is now canonical for everyone. */
export default async function LegacyPatientEtablissementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/etablissements/${encodeURIComponent(id)}`)
}
