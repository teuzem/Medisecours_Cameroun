'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import {
  AlertTriangle,
  ArrowLeftRight,
  Bath,
  Brain,
  ChevronRight,
  ClipboardList,
  Clock3,
  Droplets,
  Eye,
  Footprints,
  HeartPulse,
  Info,
  Moon,
  Move,
  NotebookPen,
  Printer,
  ShieldPlus,
  Shirt,
  Trash2,
  Utensils,
  type LucideIcon,
} from 'lucide-react'

import api from '../../../api/axios'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import Modal from '../../../components/ui/Modal'
import { useToast } from '../../../components/ui/Toast'
import { apiErrorMessage } from '../../../lib/apiError'
import DossierSearchPicker, { type DossierOption } from '../../../components/personnel/DossierSearchPicker'
import PrintableEstablishmentHeader, { PrintableLegalFooter } from '../../../components/documents/PrintableEstablishmentHeader'

async function nursingFetcher(url: string) {
  const res = await api.get(url)
  return res.data
}

type Acte = {
  id: number
  type: string
  valeur?: string | null
  cible?: string | null
  actions?: string | null
  resultat?: string | null
  details?: string | null
  createdAt: string
  modifiable?: boolean
  patient: { id: string; nom: string; prenom: string; telephone?: string | null } | null
  dossier: { id: number; numero: string } | null
  auteur?: string | null
}

type Tableau = {
  actesJour: number
  patientsVusJour: number
  transmissionsJour: number
  actesSemaine: number
  repartition?: Record<string, number>
}

type ActeType = {
  code: string
  icon: LucideIcon
  section: 'soins' | 'surveillances'
}

const ACTE_TYPES: ActeType[] = [
  { code: 'TOILETTE_COMPLETE', icon: Bath, section: 'soins' },
  { code: 'TOILETTE_PARTIELLE', icon: Bath, section: 'soins' },
  { code: 'AIDE_ALIMENTATION', icon: Utensils, section: 'soins' },
  { code: 'AIDE_HYDRATATION', icon: Droplets, section: 'soins' },
  { code: 'AIDE_HABILLAGE', icon: Shirt, section: 'soins' },
  { code: 'MOBILISATION', icon: Move, section: 'soins' },
  { code: 'PREVENTION_ESCARRE', icon: ShieldPlus, section: 'soins' },
  { code: 'AIDE_TRANSFERT', icon: ArrowLeftRight, section: 'soins' },
  { code: 'MARCHE_ACCOMPAGNEE', icon: Footprints, section: 'soins' },
  { code: 'SURVEILLANCE_ELIMINATION', icon: Eye, section: 'surveillances' },
  { code: 'SURVEILLANCE_COMPORTEMENT', icon: Brain, section: 'surveillances' },
  { code: 'SURVEILLANCE_DOULEUR', icon: HeartPulse, section: 'surveillances' },
  { code: 'SURVEILLANCE_SOMMEIL', icon: Moon, section: 'surveillances' },
]

const FIELD_CLASS =
  'w-full rounded-xl border border-[#E2DDD2] bg-white px-3 py-2 text-sm text-[#111827] outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:border-white/10 dark:bg-[#0B1A33] dark:text-white'

const LABEL_CLASS = 'mb-1.5 block text-xs font-semibold text-[#374151] dark:text-white/70'

const BUTTON_PRIMARY =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#0F2C52] px-4 text-sm font-semibold text-white transition hover:bg-[#16395F] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500'

const BUTTON_GHOST =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#D8D3C8] bg-white px-4 text-sm font-semibold text-[#26384F] transition hover:bg-[#F7F5EF] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-white/80 dark:hover:bg-white/10'

function patientName(patient: { nom: string; prenom: string } | null | undefined): string {
  if (!patient) return ''
  return `${patient.prenom ?? ''} ${patient.nom ?? ''}`.trim()
}

function formatDateTime(value: string, locale: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale.startsWith('fr') ? 'fr-FR' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  }).format(date)
}

function KpiCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-[#E3DED2] bg-white p-3.5 dark:border-white/10 dark:bg-[#0B1A33]">
      <p className="text-[11px] font-medium text-[#6B7C93] dark:text-white/55">{label}</p>
      <p className="mt-2 font-display text-[1.6rem] font-semibold leading-none tabular-nums text-[#0F2C52] dark:text-white">
        {value}
      </p>
    </div>
  )
}

export default function NursingPage() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const locale = i18n.resolvedLanguage ?? i18n.language ?? 'fr'

  const [selectedType, setSelectedType] = useState<string | null>(null)
  const [selectedDossier, setSelectedDossier] = useState<DossierOption | null>(null)
  const [valeur, setValeur] = useState('')
  const [details, setDetails] = useState('')
  const [cible, setCible] = useState('')
  const [actions, setActions] = useState('')
  const [resultat, setResultat] = useState('')
  const [saving, setSaving] = useState(false)
  const [undoTarget, setUndoTarget] = useState<Acte | null>(null)
  const [filter, setFilter] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  /* Horloge pour le compte à rebours d'annulation (15 minutes). */
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000)
    return () => window.clearInterval(timer)
  }, [])

  const httpStatus = (err: unknown): number | null =>
    (err as { response?: { status?: number } } | null)?.response?.status ?? null

  /* Ne pas enchaîner les retentatives quand l'API est absente (404) : la
     page affiche un état dédié et l'utilisateur décide de réessayer. */
  const retryOnError = useCallback((err: unknown) => httpStatus(err) !== 404, [])

  // Une fois la 404 constatée, on arrête l'intervalle (sinon le navigateur
  // frappe en boucle un service absent toutes les 20 s). La revalidation
  // au focus reste active : si le backend est redéployé, la page récupère
  // toute seule au prochain focus ; sinon l'utilisateur a le bouton
  // « Réessayer ». La 404 appartient au rendu précédent, d'où l'état différé.
  const [missingService, setMissingService] = useState(false)
  const pollInterval = missingService ? 0 : 20000

  const { data: tableau, error: tableauError, isLoading: tableauLoading, mutate: mutateTableau } = useSWR<Tableau>('/api/personnel/nursing/tableau', nursingFetcher, {
    refreshInterval: pollInterval,
    revalidateOnFocus: true,
    keepPreviousData: true,
    shouldRetryOnError: retryOnError,
  })

  const { data: actesData, isLoading, error: actesError, mutate: mutateActes } = useSWR<{ actes: Acte[] }>(
    `/api/personnel/nursing/actes${filter ? `?type=${filter}` : ''}`,
    nursingFetcher,
    { refreshInterval: pollInterval, revalidateOnFocus: true, keepPreviousData: true, shouldRetryOnError: retryOnError },
  )

  useEffect(() => {
    const next = httpStatus(tableauError) === 404 || httpStatus(actesError) === 404
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMissingService((current) => (current === next ? current : next))
  }, [tableauError, actesError])

  const actes = useMemo(() => actesData?.actes ?? [], [actesData])

  /* Actes du jour (heure locale) pour la feuille imprimable. */
  const todayActes = useMemo(() => {
    const today = new Date().toDateString()
    return actes.filter((acte) => {
      const date = new Date(acte.createdAt)
      return !Number.isNaN(date.getTime()) && date.toDateString() === today
    })
  }, [actes])
  const todayLabel = new Intl.DateTimeFormat(locale.startsWith('fr') ? 'fr-FR' : 'en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date())
  const nursingPrintRef = `NURS-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}`

  const refreshAll = useCallback(() => {
    void mutateActes()
    void mutateTableau()
  }, [mutateActes, mutateTableau])

  const resetForm = useCallback(() => {
    setSelectedType(null)
    setValeur('')
    setDetails('')
    setCible('')
    setActions('')
    setResultat('')
    setFormError(null)
  }, [])

  const selectActe = useCallback((code: string) => {
    setSelectedType((current) => (current === code ? null : code))
    setValeur('')
    setDetails('')
    setCible('')
    setActions('')
    setResultat('')
  }, [])

  const selectedMeta = ACTE_TYPES.find((entry) => entry.code === selectedType) ?? null
  const isTransmission = selectedType === 'TRANSMISSION'

  /** Compte à rebours d'annulation (fenêtre de 15 minutes côté API). */
  const undoWindowMs = 15 * 60 * 1000
  const undoRemaining = (acte: Acte): number => {
    const created = new Date(acte.createdAt).getTime()
    if (Number.isNaN(created)) return 0
    return Math.max(0, undoWindowMs - (now - created))
  }
  const formatRemaining = (ms: number): string => {
    const total = Math.floor(ms / 1000)
    const minutes = Math.floor(total / 60)
    const seconds = total % 60
    return `${minutes}:${seconds.toString().padStart(2, '0')}`
  }
  const undoFormError = formError
    ? formError === 'serveur'
      ? t('personnel.commun.erreur')
      : t(`personnel.nursing.${formError}`, { defaultValue: t('personnel.commun.erreur') })
    : null

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!selectedType) return
    setFormError(null)
    if (!selectedDossier) {
      setFormError('dossierRequis')
      toast.error(t('personnel.nursing.dossierRequis'))
      return
    }
    if (isTransmission) {
      if (cible.trim() === '' || actions.trim() === '') {
        setFormError('cibleObligatoire')
        toast.error(t('personnel.nursing.cibleObligatoire'))
        return
      }
    } else if (valeur.trim() === '' && details.trim() === '') {
      setFormError('valeurOuDetails')
      toast.error(t('personnel.nursing.valeurOuDetails'))
      return
    }

    setSaving(true)
    try {
      await api.post('/api/personnel/nursing/actes', {
        dossierId: selectedDossier.id,
        type: selectedType,
        valeur: valeur.trim() || undefined,
        details: details.trim() || undefined,
        cible: cible.trim() || undefined,
        actions: actions.trim() || undefined,
        resultat: resultat.trim() || undefined,
      })
      toast.success(t('personnel.nursing.succes'))
      resetForm()
      refreshAll()
    } catch (err: any) {
      setFormError('serveur')
      toast.error(apiErrorMessage(err, t('personnel.commun.erreur')))
    } finally {
      setSaving(false)
    }
  }

  const handleUndo = async () => {
    if (!undoTarget) return
    try {
      await api.delete(`/api/personnel/nursing/actes/${undoTarget.id}`)
      toast.success(t('personnel.nursing.annuleOk'))
      setUndoTarget(null)
      refreshAll()
    } catch (err: any) {
      toast.error(apiErrorMessage(err, t('personnel.commun.erreur')))
    }
  }

  const actesStatus = httpStatus(actesError)
  const tableauStatus = httpStatus(tableauError)
  const forbidden = actesStatus === 403 || tableauStatus === 403
  const unavailable = (actesStatus === 404 || tableauStatus === 404) && actesData == null && tableau == null
  const fullPageFailure = actesError != null && tableauError != null && actesData == null && tableau == null

  if (fullPageFailure) {
    return (
      <div className="p-6">
        <div role="alert" className="rounded-2xl border p-6 text-center text-sm dark:border-white/10">
          {forbidden ? (
            <>
              <AlertTriangle className="mx-auto mb-3 h-6 w-6 text-amber-500" aria-hidden="true" />
              <p>{t('personnel.layout.accesRefuse')}</p>
            </>
          ) : unavailable ? (
            <>
              <Info className="mx-auto mb-3 h-6 w-6 text-sky-500" aria-hidden="true" />
              <p className="font-semibold text-[#0F2C52] dark:text-white">{t('personnel.nursing.erreurs.indisponible')}</p>
              <p className="mt-2 text-xs text-[#6B7280] dark:text-white/55">{t('personnel.nursing.erreurs.indisponibleAide')}</p>
            </>
          ) : (
            <>
              <AlertTriangle className="mx-auto mb-3 h-6 w-6 text-red-500" aria-hidden="true" />
              <p>{t('personnel.nursing.erreurs.chargement')}</p>
              {actesError ? <p className="mt-2 text-xs text-[#6B7280] dark:text-white/55">{apiErrorMessage(actesError, t('personnel.commun.erreur'))}</p> : null}
            </>
          )}
          <button type="button" onClick={refreshAll} className={`${BUTTON_GHOST} mt-4`}>
            {t('personnel.commun.reessayer')}
          </button>
        </div>
      </div>
    )
  }

  const renderTypeButton = (entry: ActeType) => {
    const Icon = entry.icon
    const active = selectedType === entry.code
    const count = tableau?.repartition?.[entry.code] ?? 0
    return (
      <button
        key={entry.code}
        type="button"
        onClick={() => selectActe(entry.code)}
        aria-pressed={active}
        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
          active
            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 shadow-sm dark:bg-emerald-500/10 dark:text-emerald-100'
            : 'border-[#E3DED2] text-[#26384F] hover:border-emerald-300 hover:bg-[#F7FBF9] dark:border-white/10 dark:text-white/80 dark:hover:bg-white/5'
        }`}
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">{t(`personnel.nursing.types.${entry.code}`)}</span>
        {count > 0 ? (
          <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
            {count}
          </span>
        ) : null}
      </button>
    )
  }

  return (
    <div className="w-full space-y-4 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-semibold text-[#0F2C52] dark:text-white">
            {t('personnel.nursing.titre')}
          </h1>
          <p className="mt-1 max-w-3xl text-xs text-[#6B7280] dark:text-white/55">{t('personnel.nursing.sousTitre')}</p>
        </div>
        <button type="button" onClick={() => window.print()} className={BUTTON_GHOST} disabled={todayActes.length === 0}>
          <Printer className="h-4 w-4" aria-hidden="true" />
          {t('personnel.nursing.imprimer')}
        </button>
      </div>

      {/* KPI band : squelettes pendant le premier chargement (pas de faux 0) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-busy={tableauLoading}>
        {tableauError && !tableau ? (
          <div role="alert" className="col-span-full flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200">
            <span>{t('personnel.nursing.erreurs.tableau')}</span>
            <button type="button" onClick={() => void mutateTableau()} className="font-semibold underline">
              {t('personnel.commun.reessayer')}
            </button>
          </div>
        ) : tableauLoading && !tableau ? (
          Array.from({ length: 4 }).map((_, index) => (
            <div key={index} aria-hidden="true" className="h-[74px] animate-pulse rounded-xl border border-[#E3DED2] bg-[#F4F2EC] dark:border-white/10 dark:bg-white/5" />
          ))
        ) : (
          <>
            <KpiCard label={t('personnel.nursing.tableau.actesJour')} value={tableau?.actesJour ?? 0} />
            <KpiCard label={t('personnel.nursing.tableau.patientsVusJour')} value={tableau?.patientsVusJour ?? 0} />
            <KpiCard label={t('personnel.nursing.tableau.transmissionsJour')} value={tableau?.transmissionsJour ?? 0} />
            <KpiCard label={t('personnel.nursing.tableau.actesSemaine')} value={tableau?.actesSemaine ?? 0} />
          </>
        )}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* Record panel */}
        <section className="rounded-2xl border border-[#E3DED2] bg-white p-4 dark:border-white/10 dark:bg-[#0B1A33]">
          {/* Patient picker */}
          <div className="block">
            <span className={LABEL_CLASS}>{t('personnel.nursing.dossier')}</span>
            <DossierSearchPicker
              value={selectedDossier}
              onChange={setSelectedDossier}
              placeholder={t('personnel.nursing.dossierPlaceholder')}
            />
          </div>

          {/* Acts grid */}
          <p className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">
            {t('personnel.nursing.sections.soins')}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {ACTE_TYPES.filter((entry) => entry.section === 'soins').map(renderTypeButton)}
          </div>

          <p className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-wide text-[#8A9BAE] dark:text-white/40">
            {t('personnel.nursing.sections.surveillances')}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {ACTE_TYPES.filter((entry) => entry.section === 'surveillances').map(renderTypeButton)}
          </div>

          <button
            type="button"
            onClick={() => selectActe('TRANSMISSION')}
            aria-pressed={isTransmission}
            className={`mt-4 flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${
              isTransmission
                ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/10'
                : 'border-dashed border-amber-300/70 hover:bg-amber-50/50 dark:border-amber-500/30 dark:hover:bg-amber-500/5'
            }`}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
              <NotebookPen className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-bold text-amber-900 dark:text-amber-200">
                {t('personnel.nursing.sections.transmission')}
              </span>
              <span className="block text-[11px] text-amber-900/70 dark:text-amber-200/60">
                {t('personnel.nursing.types.TRANSMISSION')}
              </span>
            </span>
            <ChevronRight className="ml-auto h-4 w-4 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          </button>

          {/* Act form */}
          {selectedType ? (
            <form onSubmit={handleSubmit} className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0F2C52] dark:text-white">
                {selectedMeta ? <selectedMeta.icon className="h-4 w-4" aria-hidden="true" /> : null}
                {t(`personnel.nursing.types.${selectedType}`)}
              </h2>

              {undoFormError ? (
                <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {undoFormError}
                </p>
              ) : null}

              {isTransmission ? (
                <>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="cible">{t('personnel.nursing.cible')}</label>
                    <input id="cible" type="text" value={cible} onChange={(event) => { setCible(event.target.value); setFormError(null) }} placeholder={t('personnel.nursing.ciblePlaceholder')} className={FIELD_CLASS} required aria-invalid={formError === 'cibleObligatoire'} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="actions">{t('personnel.nursing.actionsLabel')}</label>
                    <textarea id="actions" rows={2} value={actions} onChange={(event) => { setActions(event.target.value); setFormError(null) }} placeholder={t('personnel.nursing.actionsPlaceholder')} className={FIELD_CLASS} required aria-invalid={formError === 'cibleObligatoire'} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="resultat">{t('personnel.nursing.resultat')}</label>
                    <textarea id="resultat" rows={2} value={resultat} onChange={(event) => setResultat(event.target.value)} placeholder={t('personnel.nursing.resultatPlaceholder')} className={FIELD_CLASS} />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="valeur">{t('personnel.nursing.valeur')}</label>
                    <input id="valeur" type="text" value={valeur} onChange={(event) => { setValeur(event.target.value); setFormError(null) }} placeholder={t('personnel.nursing.valeurPlaceholder')} className={FIELD_CLASS} aria-invalid={formError === 'valeurOuDetails'} />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="details">{t('personnel.nursing.details')}</label>
                    <textarea id="details" rows={3} value={details} onChange={(event) => { setDetails(event.target.value); setFormError(null) }} className={FIELD_CLASS} aria-invalid={formError === 'valeurOuDetails'} />
                  </div>
                </>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                {!selectedDossier ? (
                  <p className="mr-auto inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                    <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('personnel.nursing.dossierRequis')}
                  </p>
                ) : null}
                <button type="button" onClick={resetForm} className={BUTTON_GHOST}>
                  {t('personnel.commun.annuler')}
                </button>
                <button type="submit" className={BUTTON_PRIMARY} disabled={saving || !selectedDossier}>
                  {saving ? <LoadingSpinner size="sm" /> : <ClipboardList className="h-4 w-4" aria-hidden="true" />}
                  {saving ? t('personnel.nursing.enregistrement') : t('personnel.nursing.enregistrer')}
                </button>
              </div>
            </form>
          ) : null}
        </section>

        {/* Recent acts */}
        <section className="rounded-2xl border border-[#E3DED2] bg-white p-4 dark:border-white/10 dark:bg-[#0B1A33]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
              {t('personnel.nursing.historique')}
            </h2>
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className={`${FIELD_CLASS} w-auto py-1.5 text-xs`}
              aria-label={t('personnel.nursing.historique')}
            >
              <option value="">{t('personnel.soins.tous')}</option>
              {ACTE_TYPES.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {t(`personnel.nursing.types.${entry.code}`)}
                </option>
              ))}
              <option value="TRANSMISSION">{t('personnel.nursing.types.TRANSMISSION')}</option>
            </select>
          </div>

          {actesError && actes.length > 0 ? (
            <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
              <span>{t('personnel.nursing.erreurs.actualisation')}</span>
              <button type="button" onClick={() => void mutateActes()} className="font-semibold underline">
                {t('personnel.commun.reessayer')}
              </button>
            </div>
          ) : null}
          {isLoading ? (
            <div className="flex justify-center py-10"><LoadingSpinner /></div>
          ) : actesError && actes.length === 0 ? (
            <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-6 text-center text-xs text-red-800 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200">
              <p>{actesStatus === 404 ? t('personnel.nursing.erreurs.indisponible') : t('personnel.nursing.erreurs.actes')}</p>
              <button type="button" onClick={() => void mutateActes()} className={`${BUTTON_GHOST} mt-3`}>
                {t('personnel.commun.reessayer')}
              </button>
            </div>
          ) : actes.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-[#D8D3C8] p-6 text-center text-xs text-[#8A9BAE] dark:border-white/10 dark:text-white/40">
              {t('personnel.nursing.aucun')}
            </p>
          ) : (
            <ul className="mt-3 max-h-[34rem] space-y-2 overflow-y-auto">
              {actes.map((acte) => {
                const name = patientName(acte.patient)
                const isTrans = acte.type === 'TRANSMISSION'
                return (
                  <li
                    key={acte.id}
                    className={`rounded-xl border p-3 text-xs ${
                      isTrans
                        ? 'border-amber-200 bg-amber-50/60 dark:border-amber-500/25 dark:bg-amber-500/5'
                        : 'border-[#EEF1F4] dark:border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F2C52] dark:text-white">
                          {t(`personnel.nursing.types.${acte.type}`, { defaultValue: acte.type })}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-[#8A9BAE] dark:text-white/45">
                          {name || acte.dossier?.numero}
                          {acte.dossier?.numero ? ` · ${acte.dossier.numero}` : ''}
                          {acte.auteur ? ` · ${acte.auteur}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="tabular-nums text-[11px] text-[#8A9BAE] dark:text-white/40">
                          {formatDateTime(acte.createdAt, locale)}
                        </span>
                        {acte.modifiable && undoRemaining(acte) > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 tabular-nums dark:bg-red-500/10 dark:text-red-300" title={t('personnel.nursing.annulableDans', { temps: formatRemaining(undoRemaining(acte)) })}>
                            <Clock3 className="h-3 w-3" aria-hidden="true" />
                            {formatRemaining(undoRemaining(acte))}
                          </span>
                        ) : null}
                        {acte.modifiable && undoRemaining(acte) > 0 ? (
                          <button
                            type="button"
                            onClick={() => setUndoTarget(acte)}
                            className="grid h-8 w-8 place-items-center rounded-lg text-red-600 transition hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-500/10"
                            aria-label={t('personnel.nursing.annuler')}
                            title={t('personnel.nursing.annuler')}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {acte.valeur ? (
                      <p className="mt-1.5 font-medium text-[#26384F] dark:text-white/80">{acte.valeur}</p>
                    ) : null}
                    {isTrans ? (
                      <dl className="mt-1.5 space-y-1 text-[#5D6C80] dark:text-white/60">
                        <div><dt className="inline font-semibold">{t('personnel.nursing.cible')} : </dt><dd className="inline">{acte.cible}</dd></div>
                        {acte.actions ? <div><dt className="inline font-semibold">{t('personnel.nursing.actionsLabel')} : </dt><dd className="inline">{acte.actions}</dd></div> : null}
                        {acte.resultat ? <div><dt className="inline font-semibold">{t('personnel.nursing.resultat')} : </dt><dd className="inline">{acte.resultat}</dd></div> : null}
                      </dl>
                    ) : acte.details ? (
                      <p className="mt-1.5 whitespace-pre-line text-[#5D6C80] dark:text-white/60">{acte.details}</p>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Undo confirmation */}
      <Modal
        isOpen={undoTarget !== null}
        onClose={() => setUndoTarget(null)}
        title={t('personnel.nursing.annuler')}
        size="sm"
      >
        {undoTarget ? (
          <div className="space-y-4">
            <p className="text-sm text-[#26384F] dark:text-white/80">
              {t(`personnel.nursing.types.${undoTarget.type}`, { defaultValue: undoTarget.type })}
              {undoTarget.patient ? ` - ${patientName(undoTarget.patient)}` : ''}
            </p>
            {undoRemaining(undoTarget) > 0 ? (
              <p className="inline-flex items-center gap-2 text-[11px] font-medium text-red-700 dark:text-red-300">
                <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.nursing.annulableDans', { temps: formatRemaining(undoRemaining(undoTarget)) })}
              </p>
            ) : (
              <p role="alert" className="inline-flex items-center gap-2 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {t('personnel.nursing.delaiDepasse')}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setUndoTarget(null)} className={BUTTON_GHOST}>
                {t('personnel.commun.garder')}
              </button>
              <button type="button" onClick={handleUndo} disabled={undoRemaining(undoTarget) <= 0} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t('personnel.commun.annuler')}
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* ── Feuille de nursing imprimable (impression uniquement) ─────────── */}
      <style>{'@media print { body * { visibility: hidden !important; } .print-nursing, .print-nursing * { visibility: visible !important; } .print-nursing { position: absolute; inset: 0; display: block !important; padding: 10mm; font-family: Georgia, "Times New Roman", serif; font-size: 10px; color: #111; } @page { size: A4; margin: 8mm; } } @media screen { .print-nursing { display: none !important; } }'}</style>
      <div className="print-nursing" aria-hidden="true">
        <PrintableEstablishmentHeader
          overline={t('personnel.nursing.impressionTitre')}
          reference={nursingPrintRef}
        />
        <h1 style={{ fontSize: 19, margin: '2px 0 2px' }}>{t('personnel.nursing.impressionTitre')}</h1>
        <p style={{ fontSize: 10, color: '#5D6C80', margin: 0 }}>
          {t('personnel.nursing.impressionJournee', { date: todayLabel })} · {todayActes.length} {t('personnel.nursing.tableau.actesJour').toLowerCase()}
        </p>

        <div style={{ borderTop: '1px solid #D8D3C8', margin: '10px 0' }} />
        {todayActes.length === 0 ? (
          <p style={{ fontSize: 11, color: '#5D6C80', fontStyle: 'italic' }}>{t('personnel.nursing.impressionVide')}</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9 }}>
            <thead>
              <tr>
                {[t('personnel.nursing.colHeure'), t('personnel.nursing.colPatient'), t('personnel.nursing.colActe'), t('personnel.nursing.colContenu'), t('personnel.nursing.colDetails')].map((h) => (
                  <th key={h} style={{ border: '1px solid #B9BDBD', padding: '4px 6px', background: '#EDEFF3', textAlign: 'left', fontSize: 8, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#374151' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {todayActes.map((acte) => {
                const isTrans = acte.type === 'TRANSMISSION'
                const heure = new Date(acte.createdAt)
                const content = isTrans
                  ? acte.cible ?? ''
                  : [acte.valeur, acte.details ? ` (${acte.details})` : ''].filter(Boolean).join('')
                const details = isTrans
                  ? [acte.actions ? `Actions : ${acte.actions}` : '', acte.resultat ? `Résultat : ${acte.resultat}` : ''].filter(Boolean).join(' · ')
                  : acte.details ?? ''
                return (
                  <tr key={acte.id}>
                    <td style={{ border: '1px solid #C9CDD3', padding: '4px 6px', whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                      {Number.isNaN(heure.getTime()) ? '-' : heure.toLocaleTimeString(locale.startsWith('fr') ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td style={{ border: '1px solid #C9CDD3', padding: '4px 6px', verticalAlign: 'top' }}>
                      {patientName(acte.patient) || acte.dossier?.numero || '-'}
                      {acte.dossier?.numero ? <div style={{ fontSize: 8, color: '#6B7280' }}>{acte.dossier.numero}</div> : null}
                    </td>
                    <td style={{ border: '1px solid #C9CDD3', padding: '4px 6px', verticalAlign: 'top' }}>
                      {t(`personnel.nursing.types.${acte.type}`, { defaultValue: acte.type })}
                    </td>
                    <td style={{ border: '1px solid #C9CDD3', padding: '4px 6px', verticalAlign: 'top' }}>
                      {content || '-'}
                    </td>
                    <td style={{ border: '1px solid #C9CDD3', padding: '4px 6px', verticalAlign: 'top', whiteSpace: 'pre-wrap' }}>
                      {details || '-'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        <p style={{ marginTop: 14, fontSize: 8.5, color: '#5D6C80' }}>
          {t('personnel.nursing.impressionImprimee', { date: todayLabel })} - MediSecours
        </p>
        <PrintableLegalFooter reference={nursingPrintRef} />
      </div>
    </div>
  )
}
