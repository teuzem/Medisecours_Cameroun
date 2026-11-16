'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Save, PenLine, Stamp, Loader2, BadgeCheck, Sparkles, RotateCcw } from 'lucide-react'
import api from '../../api/axios'
import { useToast } from '../ui/Toast'
import GlassCard from '../ui/GlassCard'
import SignaturePad from '../ui/SignaturePad'
import { useAuth } from '../../hooks/useAuth'
import { usePersonnelMoi } from '../../hooks/useTypePersonnel'
import { useMySignature, useDocumentSeals } from '../../lib/documentSeals'

import { apiErrorMessage } from '../../lib/apiError'
/**
 * Signature numérique du médecin + cachets officiels de ses établissements
 * affiliés. La signature est injectée automatiquement dans toutes les
 * ordonnances et rapports générés (non-répudiation).
 *
 * Le « Grade / fonction » est sélectionné automatiquement depuis le profil
 * (fonction déclarée du personnel soignant, spécialité du médecin) et non
 * depuis l'ancienne signature enregistrée : chaque profil porte ainsi son
 * propre libellé au lieu de la première signature jamais enregistrée.
 */
export default function SignatureSettings() {
  const { t } = useTranslation()
  const toast = useToast()
  const { user, isPersonnel, isMedecin } = useAuth()
  const moi = usePersonnelMoi(Boolean(isPersonnel))
  const { signature, mutate } = useMySignature()
  const { seaux } = useDocumentSeals()

  const [imageData, setImageData] = useState<string | null>(null) // null = aucune nouvelle image ; '' = pad effacé
  // null = mode automatique (grade déduit du rôle du profil). Toute saisie
  // manuelle fige la valeur jusqu'à la réinitialisation.
  const [gradeInput, setGradeInput] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const storedGrade = signature?.grade?.trim() ?? ''
  // Suggestion issue du profil : fonction libre du personnel, sinon libellé
  // traduit du type de poste ; côté médecin, la spécialité.
  const typeLabel = moi?.typePersonnel ? t(`personnel.annuaire.types.${moi.typePersonnel}`) : ''
  const fromProfile = isPersonnel
    ? ((moi?.fonction ?? '').trim() || typeLabel)
    : isMedecin
      ? ((user?.specialite as string | undefined)?.trim() ?? '')
      : ''
  // Le rôle du profil prime toujours sur l'ancienne valeur enregistrée.
  const autoGrade = fromProfile || storedGrade
  const grade = gradeInput ?? autoGrade

  const imageDirty = Boolean(imageData)
  const padValue = imageData === null ? signature?.imageData ?? null : (imageData === '' ? null : imageData)
  // Le grade a-t-il changé par rapport à la signature active ?
  const gradeChanged = grade.trim() !== storedGrade
  const canSave = !saving && (imageDirty || gradeChanged)

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    try {
      const payload: Record<string, unknown> = { grade: grade.trim() || null }
      if (imageData) payload.imageData = imageData
      await api.post('/api/me/signature', payload)
      await mutate()
      setImageData(null)
      setGradeInput(null)
      toast.success(imageDirty ? t('signature.saved') : t('signature.gradeSaved'))
    } catch (err: any) {
      toast.error(apiErrorMessage(err, t('signature.saveError')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <GlassCard className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-mint-500/12 text-mint-600 dark:bg-mint-500/10 dark:text-mint-400">
              <PenLine className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-base font-semibold text-slate-800 dark:text-slate-100">
                {t('medecin.settings.signatureTitle')}
              </p>
              <p className="mt-1 max-w-xl text-xs leading-5 text-slate-500 dark:text-slate-400">
                {t('medecin.settings.signatureDesc')}
              </p>
            </div>
          </div>
          {fromProfile ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-mint-200 bg-mint-50 px-3 py-1 text-[11px] font-semibold text-mint-700 dark:border-mint-500/20 dark:bg-mint-500/10 dark:text-mint-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {fromProfile}
            </span>
          ) : null}
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_250px]">
          <div>
            <SignaturePad
              value={padValue}
              onChange={(next) => setImageData(next)}
            />

            <div className="mt-4">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="signature-grade" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {t('medecin.settings.gradeLabel')}
                </label>
                {gradeInput !== null ? (
                  <button
                    type="button"
                    onClick={() => setGradeInput(null)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-mint-700 transition hover:bg-mint-50 dark:text-mint-300 dark:hover:bg-mint-500/10"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {t('signature.gradeReset')}
                  </button>
                ) : null}
              </div>
              <input
                id="signature-grade"
                type="text"
                value={grade}
                onChange={(e) => setGradeInput(e.target.value)}
                placeholder={fromProfile || t('medecin.settings.gradePlaceholder')}
                maxLength={120}
                autoComplete="organization-title"
                className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-mint-400 focus:ring-4 focus:ring-mint-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {fromProfile ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] leading-4 text-mint-700 dark:text-mint-400">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {t('signature.gradeFromRole')}
                </p>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => void save()}
              disabled={!canSave}
              className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-mint-500 px-4 text-xs font-semibold text-primary-900 transition hover:bg-mint-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {saving ? t('signature.saving') : t('signature.save')}
            </button>
          </div>

          <div className="flex flex-col rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50/80 to-white p-4 dark:border-slate-700 dark:from-slate-900/60 dark:to-slate-900">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {t('signature.registeredTitle')}
            </p>
            {signature ? (
              <div className="mt-3">
                <div className="rounded-xl border border-slate-200/70 bg-white px-3 py-4 dark:border-slate-700 dark:bg-slate-950/40">
                  <img
                    src={signature.imageData}
                    alt={t('signature.registeredTitle')}
                    className="mx-auto max-h-20 w-auto"
                  />
                </div>
                <p className="mt-3 text-xs font-semibold leading-5 text-slate-700 dark:text-slate-200">
                  {grade ? `${grade} ` : ''}{signature.prenom} {signature.nom}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {new Date(signature.signedAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
                </p>
                <p className="mt-2 flex items-center gap-1 text-[11px] text-mint-600 dark:text-mint-400">
                  <BadgeCheck className="h-3 w-3" />
                  {t('signature.fingerprint', { hash: signature.hashShort })}
                </p>
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center dark:border-slate-700">
                <PenLine className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" aria-hidden="true" />
                <p className="mt-2 text-xs leading-5 text-slate-400">{t('signature.noneYet')}</p>
              </div>
            )}
          </div>
        </div>
      </GlassCard>

      <GlassCard className="mt-4 p-5">
        <div className="flex items-center gap-2">
          <Stamp className="h-4 w-4 text-primary-500" />
          <p className="text-[13px] font-semibold text-slate-500">
            {t('medecin.settings.affiliationStampsTitle')}
          </p>
        </div>
        <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
          {t('medecin.settings.affiliationStampsDesc')}
        </p>

        {seaux.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">{t('medecin.settings.noAffiliationStamps')}</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {seaux.map((seal) => (
              <div key={seal.centreId} className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{seal.nom}</p>
                {seal.ville && <p className="text-[11px] text-slate-400">{seal.ville}</p>}
                <div className="mt-3 flex items-end gap-4">
                  {seal.cachetUrl ? (
                    <img src={seal.cachetUrl} alt={t('medecin.settings.affiliationStampsTitle')} className="max-h-20 w-auto" />
                  ) : (
                    <span className="text-[11px] text-slate-400">{t('medecin.settings.stampPending')}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    {seal.dirigeantNom && (
                      <p className="truncate text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {seal.dirigeantNom}
                        {seal.dirigeantGrade ? <span className="text-slate-400"> - {seal.dirigeantGrade}</span> : null}
                      </p>
                    )}
                    {seal.dirigeantSignature ? (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-mint-600 dark:text-mint-400">
                        <BadgeCheck className="h-3 w-3" />
                        {t('signature.directorSigned')}
                      </p>
                    ) : seal.dirigeantNom ? (
                      <p className="mt-1 text-[11px] text-amber-500">{t('signature.directorUnsigned')}</p>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </>
  )
}
