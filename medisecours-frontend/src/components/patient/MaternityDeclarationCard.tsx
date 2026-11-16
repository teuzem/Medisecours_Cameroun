'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Baby, Loader2, Save } from 'lucide-react'
import useSWR, { mutate as globalMutate } from 'swr'
import api from '../../api/axios'
import { fetcher } from '../../lib/fetcher'
import { PATIENT_MATERNITE_KEY, PATIENT_VACCINATIONS_KEY } from '../../lib/keys'
import { useToast } from '../ui/Toast'
import { apiErrorMessage } from '../../lib/apiError'

type MaternityResponse = {
  grossesses?: unknown[]
  declared?: boolean
  declaration?: { ddr?: string | null } | null
}

const isForbidden = (error: unknown): boolean =>
  Boolean((error as { response?: { status?: number } } | null | undefined)?.response?.status === 403)

/**
 * Déclaration de grossesse de la patiente (à l'inscription ou ici).
 * Ouvre l'accès au module « Ma grossesse » ; les femmes ayant accouché
 * obtiennent le carnet de vaccination de l'enfant.
 */
export default function MaternityDeclarationCard() {
  const { t } = useTranslation()
  const toast = useToast()
  const { data, error, mutate } = useSWR<MaternityResponse>(PATIENT_MATERNITE_KEY, fetcher, {
    shouldRetryOnError: false,
  })
  const entitled = !isForbidden(error)
  // `null` = « pas encore modifié localement » → on reflète l'état du serveur.
  const [enceinteOverride, setEnceinteOverride] = useState<boolean | null>(null)
  const [ddrOverride, setDdrOverride] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const declaredFromData = Boolean(data?.declared) || (!isForbidden(error) && (data?.grossesses?.length ?? 0) > 0)
  const ddrFromData = data?.declaration?.ddr ?? ''
  const enceinte = enceinteOverride ?? declaredFromData
  const ddr = ddrOverride ?? ddrFromData

  const submit = async () => {
    if (saving) return
    setSaving(true)
    try {
      await api.patch('/api/patient/maternite/declaration', {
        enceinte,
        ddr: enceinte && ddr ? ddr : undefined,
      })
      await Promise.all([mutate(), globalMutate(PATIENT_VACCINATIONS_KEY)])
      setEnceinteOverride(null)
      setDdrOverride(null)
      toast.success(t('patient.maternite.declarationSaved'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('patient.maternite.declarationError')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-xl border border-[#E3DED2] bg-[#FBFAF6] p-4 dark:border-white/10 dark:bg-white/5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-mint-50 text-primary-700 dark:bg-primary-500/10 dark:text-mint-200">
            <Baby className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">{t('patient.settings.maMaterniteTitle')}</p>
            <p className="mt-0.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">{t('patient.settings.maMaterniteDesc')}</p>
          </div>
        </div>
      </div>
      <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#EDE9DF] bg-white px-3 py-2.5 dark:border-white/10 dark:bg-slate-900/40">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-100">{t('patient.settings.enceinteToggle')}</span>
        <input
          type="checkbox"
          className="h-4 w-4 accent-[#0E7A5F]"
          checked={enceinte}
          onChange={(event) => {
            setEnceinteOverride(event.target.checked)
            if (!event.target.checked) setDdrOverride('')
          }}
          aria-label={t('patient.settings.enceinteToggle')}
        />
      </label>
      {enceinte ? (
        <label className="mt-2 block">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{t('patient.settings.ddrLabel')}</span>
          <input
            type="date"
            value={ddr}
            max={new Date().toLocaleDateString('en-CA')}
            onChange={(event) => setDdrOverride(event.target.value)}
            className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <span className="mt-1 block text-[10px] leading-4 text-slate-400">{t('patient.settings.ddrHint')}</span>
        </label>
      ) : null}
      <button
        type="button"
        onClick={() => void submit()}
        disabled={saving}
        className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-lg bg-primary-900 px-4 text-xs font-semibold text-white transition hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
        {saving ? t('patient.settings.saving') : t('patient.settings.saveMaternity')}
      </button>
      {entitled ? null : (
        <p className="mt-2 text-[11px] leading-4 text-amber-700 dark:text-amber-300">{t('patient.settings.notEntitledNote')}</p>
      )}
    </div>
  )
}
