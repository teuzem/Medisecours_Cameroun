'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import {
  CalendarClock,
  ChevronRight,
  ClipboardPlus,
  FolderOpen,
  RefreshCw,
  Search,
  UserPlus,
  X,
} from 'lucide-react'

import api from '../../../api/axios'
import GlassCard from '../../../components/ui/GlassCard'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import UserAvatar from '../../../components/ui/UserAvatar'
import { useToast } from '../../../components/ui/Toast'
import PosteIndicateurs from '../components/PosteIndicateurs'
import MaternityBadges, { MaternityCallout, type MaternityFlag } from '../../../components/personnel/MaternityBadge'

import { apiErrorMessage } from '../../../lib/apiError'
type PatientLite = {
  id: string
  nom: string
  prenom: string
  email?: string | null
  telephone?: string | null
  photoProfil?: string | null
  dossierId?: number | null
  dossierNumero?: string | null
  dossierStatut?: string | null
  nombreVisites?: number
  derniereVisiteAt?: string | null
  dossierCreeLe?: string | null
  maternite?: MaternityFlag
}

type VitalFields = {
  ageAns: string; poidsKg: string; tailleCm: string; temperatureC: string
  tensionArterialeGauche: string; tensionArterialeDroite: string
  poulsParMin: string; spo2: string; glycemieMmol: string; notes: string
}

const EMPTY_VITALS: VitalFields = {
  ageAns: '', poidsKg: '', tailleCm: '', temperatureC: '',
  tensionArterialeGauche: '', tensionArterialeDroite: '',
  poulsParMin: '', spo2: '', glycemieMmol: '', notes: '',
}

const INPUT_CLASS =
  'w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white'

export default function PersonnelAccueilPage() {
  const { t, i18n } = useTranslation()
  const router = useRouter()
  const toast = useToast()
  const locale = i18n.language?.startsWith('en') ? 'en-GB' : 'fr-FR'

  const [query, setQuery] = useState('')
  const [affiliated, setAffiliated] = useState<PatientLite[]>([])
  const [affiliatedLoading, setAffiliatedLoading] = useState(true)
  const [affiliatedError, setAffiliatedError] = useState(false)
  const [results, setResults] = useState<PatientLite[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState(false)
  const [selected, setSelected] = useState<PatientLite | null>(null)
  const [admissionOpen, setAdmissionOpen] = useState(false)
  const [motifs, setMotifs] = useState('')
  const [vitals, setVitals] = useState<VitalFields>(EMPTY_VITALS)
  const [submitting, setSubmitting] = useState(false)

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchAbort = useRef<AbortController | null>(null)

  const loadAffiliated = useCallback(async () => {
    setAffiliatedLoading(true)
    setAffiliatedError(false)
    try {
      const res = await api.get('/api/personnel/patients')
      setAffiliated(res.data?.patients ?? [])
    } catch {
      setAffiliated([])
      setAffiliatedError(true)
    } finally {
      setAffiliatedLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) void loadAffiliated()
    })
    return () => {
      cancelled = true
      if (searchTimer.current) clearTimeout(searchTimer.current)
      searchAbort.current?.abort()
    }
  }, [loadAffiliated])

  const runSearch = useCallback((value: string) => {
    const term = value.trim()
    searchAbort.current?.abort()
    if (term.length < 2) {
      setResults([])
      setSearching(false)
      setSearchError(false)
      return
    }

    const controller = new AbortController()
    searchAbort.current = controller
    setSearching(true)
    setSearchError(false)

    api
      .get('/api/personnel/patients', { params: { q: term }, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setResults(res.data?.patients ?? [])
      })
      .catch((error: any) => {
        if (error?.code === 'ERR_CANCELED' || controller.signal.aborted) return
        setResults([])
        setSearchError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setSearching(false)
      })
  }, [])

  const onSearch = (value: string) => {
    setQuery(value)
    setSelected(null)
    setAdmissionOpen(false)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    if (value.trim().length >= 2) setSearching(true)
    searchTimer.current = setTimeout(() => runSearch(value), 180)
  }

  const clearSearch = () => {
    if (searchTimer.current) clearTimeout(searchTimer.current)
    searchAbort.current?.abort()
    setQuery('')
    setResults([])
    setSearching(false)
    setSearchError(false)
  }

  const patchVital = (key: keyof VitalFields, value: string) => {
    setVitals((prev) => ({ ...prev, [key]: value }))
  }

  const numOrNull = (value: string) => (value.trim() === '' ? null : Number(value))

  const selectPatient = (patient: PatientLite, openAdmission = false) => {
    setSelected(patient)
    setAdmissionOpen(openAdmission)
    setMotifs('')
    setVitals(EMPTY_VITALS)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    setSubmitting(true)
    try {
      const payload: Record<string, unknown> = {
        patientId: selected.id,
        motifs: motifs.trim() || undefined,
        signesVitaux: {
          ageAns: numOrNull(vitals.ageAns),
          poidsKg: numOrNull(vitals.poidsKg),
          tailleCm: numOrNull(vitals.tailleCm),
          temperatureC: numOrNull(vitals.temperatureC),
          tensionArterialeGauche: vitals.tensionArterialeGauche.trim() || undefined,
          tensionArterialeDroite: vitals.tensionArterialeDroite.trim() || undefined,
          poulsParMin: numOrNull(vitals.poulsParMin),
          spo2: numOrNull(vitals.spo2),
          glycemieMmol: numOrNull(vitals.glycemieMmol),
          notes: vitals.notes.trim() || undefined,
        },
      }
      const res = await api.post('/api/personnel/dossiers', payload)
      const nouveau = Boolean(res.data?.ouvert)
      const dossierId = res.data?.dossier?.id
      toast.success(nouveau ? t('personnel.accueil.dossierNouveau') : t('personnel.accueil.dossierExistant'))
      setSelected(null)
      setAdmissionOpen(false)
      setMotifs('')
      setVitals(EMPTY_VITALS)
      if (dossierId) {
        router.push(`/personnel/dossiers?dossier=${dossierId}`)
      } else {
        void loadAffiliated()
      }
    } catch (err: any) {
      toast.error(apiErrorMessage(err, t('personnel.commun.erreur')))
    } finally {
      setSubmitting(false)
    }
  }

  const field = (id: string, label: string, key: keyof VitalFields, type = 'text', placeholder = '') => (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
        {label}
      </label>
      <input
        id={id}
        type={type}
        step={type === 'number' ? 'any' : undefined}
        value={vitals[key]}
        onChange={(e) => patchVital(key, e.target.value)}
        placeholder={placeholder}
        className={INPUT_CLASS}
      />
    </div>
  )

  const searchingMode = query.trim().length > 0
  const searchReady = query.trim().length >= 2
  const list = searchReady ? results : affiliated
  const listLoading = searchReady ? searching : affiliatedLoading
  const listError = searchReady ? searchError : affiliatedError

  const patientMeta = (patient: PatientLite) => {
    const parts: string[] = []
    if (patient.dossierNumero) parts.push(`${t('personnel.accueil.dossier')} ${patient.dossierNumero}`)
    if ((patient.nombreVisites ?? 0) > 0) {
      parts.push(`${patient.nombreVisites} ${t('personnel.accueil.visites')}`)
    }
    if (patient.derniereVisiteAt) {
      parts.push(
        `${t('personnel.accueil.derniereVisite')} ${new Date(patient.derniereVisiteAt).toLocaleDateString(locale)}`,
      )
    }
    return parts.join(' · ')
  }

  return (
    <div className="py-4 sm:py-6">
      <h2 className="font-display text-lg font-semibold text-[#0F2C52] dark:text-white">
        {t('personnel.accueil.titre')}
      </h2>

      <PosteIndicateurs />

      <GlassCard className="mt-5 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">
              {searchReady ? t('personnel.accueil.recherchePlateforme') : t('personnel.accueil.patientsEtablissement')}
            </h3>
            <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {searchReady ? t('personnel.accueil.rechercheAide') : t('personnel.accueil.patientsEtablissementAide')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-[#F3F6FA] px-2.5 py-1 text-[11px] font-semibold text-[#1E3A5F] dark:bg-white/5 dark:text-mint-300">
              {searchReady ? results.length : affiliated.length}
            </span>
            {!searchReady ? (
              <button
                type="button"
                onClick={() => void loadAffiliated()}
                disabled={affiliatedLoading}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-2.5 text-[11px] font-semibold text-[#4B5563] transition hover:bg-[#F9FAFB] disabled:opacity-50 dark:border-white/10 dark:text-[#D1D5DB] dark:hover:bg-white/5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${affiliatedLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                {t('personnel.accueil.rafraichir')}
              </button>
            ) : null}
          </div>
        </div>

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={t('personnel.accueil.rechercherPatient')}
            aria-label={t('personnel.accueil.rechercherPatient')}
            className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2.5 pl-9 pr-10 text-sm dark:border-white/10 dark:bg-[#0B1A33] dark:text-white"
          />
          {query ? (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#374151] dark:hover:bg-white/10 dark:hover:text-white"
              aria-label={t('personnel.commun.fermer')}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {searchingMode && !searchReady ? (
          <p className="mt-3 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {t('personnel.accueil.minimumRecherche')}
          </p>
        ) : null}

        {listLoading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
            <LoadingSpinner size="sm" />
            {searchReady ? t('personnel.commun.rechercheEnCours') : t('personnel.accueil.chargementPatients')}
          </div>
        ) : listError ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
            <span className="min-w-0 flex-1">{t('personnel.commun.erreur')}</span>
            <button
              type="button"
              onClick={() => (searchReady ? runSearch(query) : void loadAffiliated())}
              className="font-semibold underline underline-offset-2"
            >
              {t('personnel.accueil.rafraichir')}
            </button>
          </div>
        ) : list.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-medium text-[#6B7280] dark:text-[#9CA3AF]">
              {searchReady
                ? t('personnel.accueil.aucunPatient')
                : t('personnel.accueil.aucunPatientEtablissement')}
            </p>
            {!searchingMode ? (
              <p className="mt-1 text-xs text-[#9CA3AF] dark:text-[#6B7280]">
                {t('personnel.accueil.rechercheAideCourte')}
              </p>
            ) : null}
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-[#F3F4F6] dark:divide-white/5">
            {list.map((patient) => (
              <li key={patient.id} className="flex items-center gap-3 py-2.5">
                <button
                  type="button"
                  onClick={() => selectPatient(patient)}
                  className={`flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-1 text-left transition hover:bg-[#F9FAFB] dark:hover:bg-white/5 ${
                    selected?.id === patient.id ? 'bg-[#F3F6FA] dark:bg-white/5' : ''
                  }`}
                >
                  <UserAvatar name={`${patient.prenom} ${patient.nom}`} photo={patient.photoProfil} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-[#111827] dark:text-white">
                        {patient.prenom} {patient.nom}
                      </p>
                      <MaternityBadges flag={patient.maternite} />
                      {patient.dossierId ? (
                        <span className="inline-flex items-center rounded-full bg-mint-50 px-2 py-0.5 text-[10px] font-semibold text-mint-700 dark:bg-mint-500/10 dark:text-mint-300">
                          {t('personnel.accueil.dossierOuvert')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-semibold text-[#6B7280] dark:bg-white/5 dark:text-[#9CA3AF]">
                          {t('personnel.accueil.patientPlateforme')}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {patient.telephone ?? patient.email ?? t('personnel.accueil.sansContact')}
                    </p>
                    {patientMeta(patient) ? (
                      <p className="mt-0.5 truncate text-[11px] text-[#14735A] dark:text-mint-400">{patientMeta(patient)}</p>
                    ) : null}
                  </div>
                </button>
                {patient.dossierId ? (
                  <Link
                    href={`/personnel/dossiers?dossier=${patient.dossierId}`}
                    className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#0F2C52] px-2.5 text-[11px] font-semibold text-white transition hover:bg-[#16395F] dark:bg-mint-600 dark:hover:bg-mint-500"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('personnel.accueil.ouvrirDossier')}</span>
                    <ChevronRight className="h-3.5 w-3.5 sm:hidden" aria-hidden="true" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => selectPatient(patient, true)}
                    className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#D7E4DE] bg-white px-2.5 text-[11px] font-semibold text-[#14735A] transition hover:bg-[#F3FAF7] dark:border-mint-500/30 dark:bg-transparent dark:text-mint-300 dark:hover:bg-mint-500/10"
                  >
                    <ClipboardPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('personnel.accueil.admettre')}</span>
                    <ChevronRight className="h-3.5 w-3.5 sm:hidden" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {selected ? (
        <GlassCard className="mt-5 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar name={`${selected.prenom} ${selected.nom}`} photo={selected.photoProfil} size="lg" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#111827] dark:text-white">
                  {selected.prenom} {selected.nom}
                </p>
                {selected.maternite?.enceinte || selected.maternite?.mereBebe ? (
                  <div className="mt-1">
                    <MaternityBadges flag={selected.maternite} />
                  </div>
                ) : null}
                <p className="truncate text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  {selected.telephone ?? selected.email ?? t('personnel.accueil.sansContact')}
                </p>
                {selected.dossierId ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2 py-0.5 text-[11px] font-semibold text-mint-700 dark:bg-mint-500/10 dark:text-mint-300">
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                    {selected.dossierNumero
                      ? `${t('personnel.accueil.dossier')} ${selected.dossierNumero}`
                      : t('personnel.accueil.dossierOuvert')}
                    {selected.derniereVisiteAt
                      ? ` · ${t('personnel.accueil.derniereVisite')} ${new Date(selected.derniereVisiteAt).toLocaleDateString(locale)}`
                      : ''}
                  </p>
                ) : (
                  <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-semibold text-[#6B7280] dark:bg-white/5 dark:text-[#9CA3AF]">
                    {t('personnel.accueil.patientPlateforme')}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelected(null)
                setAdmissionOpen(false)
              }}
              className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#F3F4F6] dark:hover:bg-white/5"
              aria-label={t('personnel.commun.fermer')}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {selected.dossierId ? (
              <Link
                href={`/personnel/dossiers?dossier=${selected.dossierId}`}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#16395F] dark:bg-mint-600 dark:hover:bg-mint-500"
              >
                <FolderOpen className="h-4 w-4" aria-hidden="true" />
                {t('personnel.accueil.ouvrirDossier')}
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => setAdmissionOpen((open) => !open)}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#D7E4DE] bg-white px-4 text-xs font-semibold text-[#14735A] transition hover:bg-[#F3FAF7] dark:border-mint-500/30 dark:bg-transparent dark:text-mint-300 dark:hover:bg-mint-500/10"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {selected.dossierId
                ? t('personnel.accueil.nouvelleAdmission')
                : t('personnel.accueil.admettre')}
            </button>
          </div>

          {admissionOpen ? (
            <form onSubmit={submit} className="mt-5 border-t border-[#F3F4F6] pt-5 dark:border-white/10">
              <MaternityCallout flag={selected.maternite} />

              <div>
                <label htmlFor="motifs" className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  {t('personnel.accueil.motifs')}
                </label>
                <input
                  id="motifs"
                  value={motifs}
                  onChange={(e) => setMotifs(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <h3 className="mt-5 font-display text-sm font-semibold text-[#0F2C52] dark:text-white">
                {t('personnel.accueil.signesVitaux')}
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {field('v-age', t('personnel.accueil.ageAns'), 'ageAns', 'number')}
                {field('v-poids', t('personnel.accueil.poids'), 'poidsKg', 'number')}
                {field('v-taille', t('personnel.accueil.taille'), 'tailleCm', 'number')}
                {field('v-temp', t('personnel.accueil.temperature'), 'temperatureC', 'number')}
                {field('v-tag', t('personnel.accueil.taGauche'), 'tensionArterialeGauche', 'text', '120/80')}
                {field('v-tad', t('personnel.accueil.taDroite'), 'tensionArterialeDroite', 'text', '120/80')}
                {field('v-pouls', t('personnel.accueil.pouls'), 'poulsParMin', 'number')}
                {field('v-spo2', t('personnel.accueil.spo2'), 'spo2', 'number')}
                {field('v-gly', t('personnel.accueil.glycemie'), 'glycemieMmol', 'number')}
              </div>
              <div className="mt-3">
                <label htmlFor="v-notes" className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  {t('personnel.accueil.notes')}
                </label>
                <textarea
                  id="v-notes"
                  rows={2}
                  value={vitals.notes}
                  onChange={(e) => patchVital('notes', e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F2C52] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#16395F] disabled:opacity-60 dark:bg-mint-600"
              >
                {submitting ? <LoadingSpinner size="sm" /> : <UserPlus className="h-4 w-4" aria-hidden="true" />}
                {t('personnel.accueil.admettre')}
              </button>
            </form>
          ) : null}
        </GlassCard>
      ) : null}
    </div>
  )
}
