'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Link from 'next/link'
import useSWR from 'swr'
import { Download, Eye, FileText, Fingerprint, LoaderCircle, Stamp } from 'lucide-react'

import api from '../../../api/axios'
import GlassCard from '../../../components/ui/GlassCard'
import SectionHeader from '../../../components/ui/SectionHeader'
import DocumentPreviewModal from '../../../components/documents/DocumentPreviewModal'

async function documentsFetcher(url: string) {
  const res = await api.get(url)
  return res.data
}

type Acte = {
  id: number
  titre: string
  details?: Record<string, unknown> | null
  dossierId?: number | null
  dossierNumero?: string | null
  patient?: string | null
  auteur?: string | null
  signatureHash?: string | null
  cachetUrl?: string | null
  createdAt: string
}

function pdfHref(acte: Acte): string {
  return `/api/personnel/dossiers/${acte.dossierId}/document/${acte.id}/pdf`
}

/**
 * Totale des documents officiels émis dans l'établissement : éventuels
 * signés et cachetés, téléchargement PDF à la demande.
 */
export default function PersonnelDocumentsPage() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const [preview, setPreview] = useState<Acte | null>(null)

  const { data, isLoading } = useSWR('/api/personnel/documents', documentsFetcher, {
    revalidateOnFocus: false,
    refreshInterval: 20000,
    keepPreviousData: true,
  })
  const documents = (data?.documents ?? []) as Acte[]

  return (
    <div className="py-4 sm:py-6">
      <SectionHeader title={t('personnel.documents.titre')} description={t('personnel.documents.sousTitre')} />

      <GlassCard className="mt-5 p-4 sm:p-5">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[#6B7280]">
            <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
          </div>
        ) : documents.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.documents.vide')}</p>
        ) : (
          <ul className="divide-y divide-[#F3F4F6] dark:divide-white/5">
            {documents.map((acte) => {
              const reference = typeof acte.details?.reference === 'string' ? acte.details.reference : null
              return (
                <li key={acte.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#E7F7F0] text-[#14735A]">
                      <FileText className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0F2C52] dark:text-white">{acte.titre}</p>
                      <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                        {acte.patient ? `${t('personnel.documents.patient')} : ${acte.patient} · ` : ''}
                        {acte.auteur ? `${acte.auteur} · ` : ''}
                        {new Date(acte.createdAt).toLocaleString(locale)}
                        {reference ? ` · ${t('personnel.actes.documentReference')} ${reference}` : ''}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                        {acte.signatureHash ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#14735A] dark:text-emerald-300">
                            <Fingerprint className="h-3.5 w-3.5" aria-hidden="true" />
                            SHA-256 <code>{acte.signatureHash.slice(0, 12)}…</code>
                          </span>
                        ) : null}
                        {acte.cachetUrl ? (
                          <span className="inline-flex items-center gap-1">
                            <Stamp className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('personnel.dossier.cachet')}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </div>

                  {acte.dossierId ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreview(acte)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 text-xs font-semibold text-[#374151] transition hover:bg-[#F3F4F6] dark:border-white/10 dark:text-white/80 dark:hover:bg-white/10"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('documents.preview.titre')}
                      </button>
                      <a
                        href={pdfHref(acte)}
                        onClick={(event) => {
                          // Le PDF passe par l'API authentifiée (token JWT) :
                          // on récupère le binaire puis on ouvre le document.
                          event.preventDefault()
                          void api
                            .get(pdfHref(acte), { responseType: 'blob' })
                            .then((res) => {
                              const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }))
                              const link = document.createElement('a')
                              link.href = url
                              link.download = `document-${acte.id}.pdf`
                              link.click()
                              URL.revokeObjectURL(url)
                            })
                        }}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0F2C52] px-3 text-xs font-semibold text-white transition hover:bg-[#16395F] dark:bg-mint-600 dark:hover:bg-mint-500"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('personnel.documents.telecharger')}
                      </a>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </GlassCard>

      <p className="mt-4 text-center text-xs text-[#6B7280] dark:text-[#9CA3AF]">
        <Link href="/personnel/dossiers" className="font-semibold text-[#1E3A5F] hover:underline dark:text-emerald-300">
          {t('personnel.layout.dossiers')}
        </Link>
      </p>

      <DocumentPreviewModal
        open={preview !== null}
        onClose={() => setPreview(null)}
        src={preview ? pdfHref(preview) : null}
        fileName={preview ? `document-${preview.id}.pdf` : null}
        mimeType="application/pdf"
        title={preview?.titre}
        signed={Boolean(preview?.signatureHash)}
      />
    </div>
  )
}
