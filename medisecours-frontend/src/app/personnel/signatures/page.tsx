'use client'

import { useTranslation } from 'react-i18next'
import Image from 'next/image'
import { PenLine, ShieldCheck, Stamp } from 'lucide-react'

import GlassCard from '../../../components/ui/GlassCard'
import SectionHeader from '../../../components/ui/SectionHeader'
import SignatureSettings from '../../../components/medecin/SignatureSettings'
import { useDocumentSeals } from '../../../lib/documentSeals'

/**
 * Signatures & cachets : la signature numérique personnelle (utilisée sur
 * les soins, les documents et les clôtures) et les sceaux de
 * l'établissement (cachet officiel, signature du dirigeant).
 */
export default function PersonnelSignaturesPage() {
  const { t } = useTranslation()
  const { seaux } = useDocumentSeals()
  const seal = seaux[0] ?? null

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <SectionHeader title={t('personnel.signatures.titre')} description={t('personnel.signatures.sousTitre')} />

      <div className="mt-5 space-y-5">
        <SignatureSettings />

        <GlassCard className="p-5">
          <h2 className="flex items-center gap-2 font-display text-sm font-extrabold text-[#0F2C52] dark:text-white">
            <Stamp className="h-4 w-4 text-[#14735A]" aria-hidden="true" />
            {t('personnel.signatures.sceaux')}
          </h2>

          {!seal ? (
            <p className="mt-3 text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.signatures.aucunSceau')}</p>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-5">
              {seal.cachetUrl ? (
                <div className="text-center">
                  <div className="relative h-28 w-28 overflow-hidden rounded-2xl border border-[#EDF3F8] bg-white dark:border-white/10">
                    <Image src={seal.cachetUrl} alt={t('personnel.signatures.cachet')} fill unoptimized sizes="112px" className="object-contain" />
                  </div>
                  <p className="mt-2 text-[11px] font-bold text-[#6B7280] dark:text-[#9CA3AF]">{t('personnel.signatures.cachet')}</p>
                </div>
              ) : null}

              <div className="min-w-0">
                <p className="font-display text-base font-extrabold text-[#0F2C52] dark:text-white">{seal.nom}</p>
                {seal.ville ? <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">{seal.ville}</p> : null}
                {seal.dirigeantNom ? (
                  <p className="mt-2 text-xs font-semibold text-[#466F99] dark:text-white/60">
                    {seal.dirigeantNom}
                    {seal.dirigeantGrade ? ` — ${seal.dirigeantGrade}` : ''}
                  </p>
                ) : null}
                {seal.dirigeantSignature?.imageData ? (
                  <div className="mt-2">
                    <Image
                      src={seal.dirigeantSignature.imageData}
                      alt={t('personnel.signatures.dirigeant')}
                      width={180}
                      height={56}
                      unoptimized
                      className="h-14 w-auto object-contain"
                    />
                    <p className="text-[10px] text-[#8A9BAE] dark:text-white/40">{t('personnel.signatures.dirigeant')} · {seal.dirigeantSignature.hashShort}…</p>
                  </div>
                ) : null}
              </div>

              <p className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-[#E7F7F0] px-3 py-1.5 text-[11px] font-bold text-[#14735A] dark:bg-emerald-500/10 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.signatures.personnel')}
                <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              </p>
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  )
}
