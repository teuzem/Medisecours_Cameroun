'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  AlertCircle,
  Ambulance,
  ArrowLeft,
  ArrowRight,
  Baby,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  HeartPulse,
  Library,
  LoaderCircle,
  Mail,
  Pill,
  Search,
  Stethoscope,
  Trash2,
  Upload,
  UserPlus,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { useToast } from '@/components/ui/Toast'
import { useAuth } from '@/hooks/useAuth'
import { destinationForUser } from '@/lib/auth-routing'
import AuthLayout from '@/components/auth/AuthLayout'

import { apiErrorMessage } from '../../../lib/apiError'
type CentreLite = {
  id: number
  nom: string
  ville?: string | null
  type?: string | null
}

type DocDraft = {
  key: string
  typeDocument: string
  titre: string
  fichierData: string | null
  fileName: string
  size: number
}

type Draft = {
  nom: string
  prenom: string
  email: string
  telephone: string
  password: string
  confirmation: string
  typePersonnel: string
  fonction: string
  numeroOrdre: string
  consent: boolean
}

type FieldErrors = Record<string, string>

// Roles proposés à l'inscription du personnel (sans aucun compte ou mot de passe).
const ROLE_TYPES = [
  'RECEPTIONNISTE',
  'INFIRMIER',
  'AIDE_SOIGNANT',
  'PHARMACIEN',
  'AMBULANCIER',
  'SAGE_FEMME',
  'TECHNICIEN_LABO',
  'MANIPULATEUR_RADIO',
  'ARCHIVISTE',
] as const

const TYPES_DOC = ['DIPLOME', 'ATTESTATION_FONCTION', 'CARMED', 'CERTIFICAT', 'AUTRE'] as const

const TYPE_DOC_KEYS: Record<string, string> = {
  DIPLOME: 'personnel.inscription.documentDiplome',
  ATTESTATION_FONCTION: 'personnel.inscription.documentAttestation',
  CARMED: 'personnel.inscription.documentCarmed',
  CERTIFICAT: 'personnel.inscription.documentCertificat',
  AUTRE: 'personnel.inscription.documentAutre',
}

const ROLE_ICONS: Record<string, LucideIcon> = {
  RECEPTIONNISTE: Building2,
  INFIRMIER: Stethoscope,
  AIDE_SOIGNANT: HeartPulse,
  PHARMACIEN: Pill,
  AMBULANCIER: Ambulance,
  SAGE_FEMME: Baby,
  TECHNICIEN_LABO: FlaskConical,
  MANIPULATEUR_RADIO: ClipboardList,
  ARCHIVISTE: Library,
}

const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_FILE_BYTES = 2_200_000

const EMPTY_DRAFT: Draft = {
  nom: '',
  prenom: '',
  email: '',
  telephone: '',
  password: '',
  confirmation: '',
  typePersonnel: '',
  fonction: '',
  numeroOrdre: '',
  consent: false,
}

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 aria-[invalid=true]:border-red-500 aria-[invalid=true]:ring-4 aria-[invalid=true]:ring-red-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-mint-400 dark:focus:bg-slate-900 dark:aria-[invalid=true]:border-red-400'

const labelClass = 'mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200'

function extractCentres(response: { data?: unknown }): CentreLite[] {
  const data = response.data as { 'hydra:member'?: unknown; member?: unknown; centres?: unknown; results?: unknown } | undefined
  const raw = data?.['hydra:member'] ?? data?.member ?? data?.centres ?? data?.results ?? response.data
  return Array.isArray(raw) ? (raw as CentreLite[]) : []
}

function PasswordMeter({ value }: { value: string }) {
  const { t } = useTranslation()
  const score = [
    value.length >= 8,
    /[a-z]/.test(value) && /[A-Z]/.test(value),
    /\d/.test(value),
    /[\W_]/.test(value),
  ].filter(Boolean).length
  const tones = ['bg-slate-200 dark:bg-slate-800', 'bg-red-400', 'bg-amber-400', 'bg-emerald-500', 'bg-emerald-600']

  return (
    <div className="mt-2">
      <div
        className="flex gap-1.5"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={score}
        aria-label={t('personnel.portail.inscription.forceMotDePasse')}
      >
        {[0, 1, 2, 3].map((index) => (
          <span
            key={index}
            className={`h-1 flex-1 rounded-full transition-colors ${index < score ? tones[score] : tones[0]}`}
          />
        ))}
      </div>
      <p className={`mt-1.5 text-[11px] ${score >= 3 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}>
        {t('personnel.portail.inscription.forceMotDePasse')}
      </p>
    </div>
  )
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium leading-4 text-red-600">
      <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
      {message}
    </p>
  )
}

function PersonnelInscriptionInner() {
  const { t, i18n } = useTranslation()
  const router = useRouter()
  const toast = useToast()
  const { user, isAuthenticated, isPersonnel, mounted } = useAuth()
  const reducedMotion = useReducedMotion()

  const [showPassword, setShowPassword] = useState(false)

  const [step, setStep] = useState(1)
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [centre, setCentre] = useState<CentreLite | null>(null)
  const [centreQuery, setCentreQuery] = useState('')
  const [centres, setCentres] = useState<CentreLite[]>([])
  const [searching, setSearching] = useState(false)
  const [docs, setDocs] = useState<DocDraft[]>([])
  const [errors, setErrors] = useState<FieldErrors>({})
  const [registerLoading, setRegisterLoading] = useState(false)
  const [registerError, setRegisterError] = useState('')
  const [registerDone, setRegisterDone] = useState(false)
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const patchDraft = useCallback((patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setErrors((current) => {
      if (Object.keys(current).length === 0) return current
      const next = { ...current }
      for (const key of Object.keys(patch)) delete next[key]
      return next
    })
  }, [])

  useEffect(() => {
    if (!mounted || !isAuthenticated) return
    if (isPersonnel) {
      router.replace('/personnel/tableau-de-bord')
      return
    }
    router.replace(destinationForUser(user ?? {}))
  }, [isAuthenticated, isPersonnel, mounted, router, user])

  const searchCentres = useCallback((query: string) => {
    setCentreQuery(query)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    if (query.trim().length < 2) {
      setCentres([])
      setSearching(false)
      return
    }
    setSearching(true)
    searchTimer.current = setTimeout(async () => {
      try {
        const response = await api.get('/api/carte/etablissements', {
          params: { q: query.trim(), limit: 10 },
        })
        setCentres(extractCentres(response).slice(0, 8))
      } catch {
        setCentres([])
      } finally {
        setSearching(false)
      }
    }, 250)
  }, [])

  const addDoc = () => {
    setDocs((current) => [
      ...current,
      {
        key: `${Date.now()}-${current.length}`,
        typeDocument: 'DIPLOME',
        titre: '',
        fichierData: null,
        fileName: '',
        size: 0,
      },
    ])
    setErrors((current) => {
      const next = { ...current }
      delete next.pieces
      return next
    })
  }

  const removeDoc = (key: string) => {
    setDocs((current) => current.filter((doc) => doc.key !== key))
  }

  const patchDoc = (key: string, patch: Partial<DocDraft>) => {
    setDocs((current) => current.map((doc) => (doc.key === key ? { ...doc, ...patch } : doc)))
    setErrors((current) => {
      const next = { ...current }
      delete next.pieces
      return next
    })
  }

  const pickFile = (key: string, file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error(t('personnel.portail.inscription.erreurFichier'))
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      toast.error(t('personnel.portail.inscription.erreurTaille'))
      return
    }
    const reader = new FileReader()
    reader.onload = () =>
      patchDoc(key, {
        fichierData: String(reader.result),
        fileName: file.name,
        size: file.size,
      })
    reader.readAsDataURL(file)
  }

  const validateStep = (currentStep: number): FieldErrors => {
    const next: FieldErrors = {}
    if (currentStep === 1) {
      if (!draft.nom.trim()) next.nom = t('personnel.portail.inscription.erreurNom')
      if (!draft.prenom.trim()) next.prenom = t('personnel.portail.inscription.erreurPrenom')
      if (!EMAIL_PATTERN.test(draft.email.trim())) next.email = t('personnel.portail.inscription.erreurEmail')
      if (!PASSWORD_PATTERN.test(draft.password)) next.password = t('personnel.portail.inscription.erreurMotDePasse')
      if (draft.confirmation !== draft.password) next.confirmation = t('personnel.portail.inscription.erreurConfirmation')
      if (!draft.typePersonnel) next.typePersonnel = t('personnel.portail.inscription.erreurRole')
    }
    if (currentStep === 2 && !centre) {
      next.etablissement = t('personnel.portail.inscription.erreurEtablissement')
    }
    if (currentStep === 3) {
      const validDocs = docs.filter((doc) => doc.fichierData)
      if (validDocs.length === 0) next.pieces = t('personnel.portail.inscription.erreurPiece')
      if (!draft.consent) next.consent = t('personnel.portail.inscription.erreurConsentement')
    }
    return next
  }

  const goNext = () => {
    const nextErrors = validateStep(step)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setStep((current) => Math.min(3, current + 1))
  }

  const goPrevious = () => {
    setErrors({})
    setStep((current) => Math.max(1, current - 1))
  }

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault()
    const nextErrors = validateStep(3)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setRegisterLoading(true)
    setRegisterError('')
    try {
      await api.post('/api/personnel/register', {
        email: draft.email.trim(),
        password: draft.password,
        nom: draft.nom.trim(),
        prenom: draft.prenom.trim(),
        telephone: draft.telephone.trim(),
        typePersonnel: draft.typePersonnel,
        etablissementId: centre?.id,
        fonction: draft.fonction.trim() || undefined,
        numeroOrdre: draft.numeroOrdre.trim() || undefined,
        documents: docs
          .filter((doc) => doc.fichierData)
          .map((doc) => ({
            typeDocument: doc.typeDocument,
            titre: doc.titre.trim() || undefined,
            fichierData: doc.fichierData,
          })),
      })
      setRegisterDone(true)
      toast.success(t('personnel.portail.inscription.succesTitre'))
    } catch (error: any) {
      const detail = apiErrorMessage(error, '')
      setRegisterError(detail || t('personnel.portail.inscription.erreur'))
    } finally {
      setRegisterLoading(false)
    }
  }

  const centreTypeLabel = useCallback(
    (type?: string | null) => {
      if (!type) return null
      const key = `visitor.carte.type.${type.toLowerCase()}`
      return i18n.exists(key) ? t(key) : type.replaceAll('_', ' ')
    },
    [i18n, t],
  )

  const reveal = reducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const },
      }

  const selectedRole = draft.typePersonnel

  if (isAuthenticated && mounted) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-sable dark:bg-primary-900">
        <LoadingSpinner label={t('personnel.layout.chargement')} />
      </div>
    )
  }

  return (
    <AuthLayout
      variant="personnel"
      title={t('personnel.portail.inscription.titre')}
      description={t('personnel.portail.inscription.intro')}
    >
      <div>
                <AnimatePresence mode="wait" initial={false}>
                  {registerDone ? (
                    <motion.div key="succes" {...reveal} className="py-3 text-center">
                      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-700 ring-8 ring-emerald-50/60">
                        <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
                      </span>
                      <h2 className="mt-5 font-display text-[1.5rem] font-semibold text-primary-500 dark:text-white">
                        {t('personnel.portail.inscription.succesTitre')}
                      </h2>
                      <p className="mx-auto mt-2 max-w-[420px] text-[13px] leading-6 text-slate-600 dark:text-slate-400">
                        {t('personnel.portail.inscription.succesTexte', {
                          etablissement: centre?.nom ?? '',
                        })}
                      </p>

                      <ol className="mx-auto mt-6 max-w-[420px] space-y-3 text-left">
                        {[
                          'succesEtape1',
                          'succesEtape2',
                          'succesEtape3',
                        ].map((key, index) => (
                          <li key={key} className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-3">
                            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-mint-100 dark:bg-primary-900 text-[11px] font-semibold text-primary-600 dark:text-mint-400">
                              {index + 1}
                            </span>
                            <span className="text-[12px] leading-5 text-slate-700 dark:text-slate-200">
                              {t(`personnel.portail.inscription.${key}`)}
                            </span>
                          </li>
                        ))}
                      </ol>

                      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
                        <Link
                          href="/personnel/connexion"
                          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 text-[13px] font-semibold text-white transition hover:bg-primary-600"
                        >
                          {t('personnel.portail.inscription.retourConnexion')}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                        <Link
                          href="/personnels"
                          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 text-[13px] font-semibold text-primary-600 dark:text-mint-400 transition hover:border-slate-300 dark:hover:border-slate-600"
                        >
                          {t('personnel.portail.annuaire')}
                        </Link>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div key="inscription" {...reveal}>
                      {/* Le titre et le chapeau sont rendus par AuthLayout :
                          on garde uniquement le badge d'étape. */}
                      <div className="mt-6 flex items-center justify-end">
                        <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                          {t('personnel.portail.inscription.etape', { current: step })}
                        </span>
                      </div>

                      <ol className="mt-5 flex items-center gap-2" aria-label={t('personnel.portail.inscription.progression')}>
                        {[
                          { number: 1, label: t('personnel.portail.inscription.etape1') },
                          { number: 2, label: t('personnel.portail.inscription.etape2') },
                          { number: 3, label: t('personnel.portail.inscription.etape3') },
                        ].map((item, index) => {
                          const done = step > item.number
                          const active = step === item.number
                          return (
                            <li key={item.number} className="flex min-w-0 flex-1 items-center gap-2">
                              <span
                                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-semibold transition ${
                                  done
                                    ? 'bg-emerald-600 text-white'
                                    : active
                                      ? 'bg-primary-500 text-white'
                                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : item.number}
                              </span>
                              <span
                                className={`hidden truncate text-[11px] font-semibold sm:block ${
                                  active ? 'text-primary-600 dark:text-mint-400' : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {item.label}
                              </span>
                              {index < 2 ? (
                                <span
                                  className={`ml-auto h-px min-w-3 flex-1 ${done ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-800'}`}
                                  aria-hidden="true"
                                />
                              ) : null}
                            </li>
                          )
                        })}
                      </ol>

                      <form onSubmit={handleRegister} className="mt-5" noValidate>
                        <AnimatePresence mode="wait" initial={false}>
                          {step === 1 ? (
                            <motion.div
                              key="etape-1"
                              initial={reducedMotion ? false : { opacity: 0, x: 10 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={reducedMotion ? undefined : { opacity: 0, x: -10 }}
                              transition={{ duration: 0.2 }}
                              className="space-y-4"
                            >
                              <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                  <label htmlFor="draft-nom" className={labelClass}>
                                    {t('personnel.portail.inscription.nom')}
                                  </label>
                                  <input
                                    id="draft-nom"
                                    value={draft.nom}
                                    onChange={(event) => patchDraft({ nom: event.target.value })}
                                    autoComplete="family-name"
                                    placeholder={t('personnel.portail.inscription.nomPlaceholder')}
                                    className={inputClass}
                                    aria-invalid={Boolean(errors.nom) || undefined}
                                    aria-describedby={errors.nom ? 'erreur-nom' : undefined}
                                  />
                                  <FieldError id="erreur-nom" message={errors.nom} />
                                </div>
                                <div>
                                  <label htmlFor="draft-prenom" className={labelClass}>
                                    {t('personnel.portail.inscription.prenom')}
                                  </label>
                                  <input
                                    id="draft-prenom"
                                    value={draft.prenom}
                                    onChange={(event) => patchDraft({ prenom: event.target.value })}
                                    autoComplete="given-name"
                                    placeholder={t('personnel.portail.inscription.prenomPlaceholder')}
                                    className={inputClass}
                                    aria-invalid={Boolean(errors.prenom) || undefined}
                                    aria-describedby={errors.prenom ? 'erreur-prenom' : undefined}
                                  />
                                  <FieldError id="erreur-prenom" message={errors.prenom} />
                                </div>
                              </div>

                              <div>
                                <label htmlFor="draft-email" className={labelClass}>
                                  {t('personnel.portail.inscription.email')}
                                </label>
                                <div className="relative">
                                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                                  <input
                                    id="draft-email"
                                    type="email"
                                    autoComplete="email"
                                    value={draft.email}
                                    onChange={(event) => patchDraft({ email: event.target.value })}
                                    placeholder={t('personnel.portail.connexion.emailPlaceholder')}
                                    className={`${inputClass} pl-10`}
                                    aria-invalid={Boolean(errors.email) || undefined}
                                    aria-describedby={errors.email ? 'erreur-email' : undefined}
                                  />
                                </div>
                                <FieldError id="erreur-email" message={errors.email} />
                              </div>

                              <div>
                                <label htmlFor="draft-telephone" className={labelClass}>
                                  {t('personnel.portail.inscription.telephone')}
                                </label>
                                <input
                                  id="draft-telephone"
                                  type="tel"
                                  autoComplete="tel"
                                  value={draft.telephone}
                                  onChange={(event) => patchDraft({ telephone: event.target.value })}
                                  placeholder={t('personnel.portail.inscription.telephonePlaceholder')}
                                  className={inputClass}
                                />
                              </div>

                              <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                  <label htmlFor="draft-password" className={labelClass}>
                                    {t('personnel.portail.inscription.motDePasse')}
                                  </label>
                                  <div className="relative">
                                    <input
                                      id="draft-password"
                                      type="password"
                                      autoComplete="new-password"
                                      value={draft.password}
                                      onChange={(event) => patchDraft({ password: event.target.value })}
                                      placeholder={t('personnel.portail.inscription.motDePassePlaceholder')}
                                      className={`${inputClass} pr-10`}
                                      aria-invalid={Boolean(errors.password) || undefined}
                                      aria-describedby={errors.password ? 'erreur-password' : undefined}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowPassword((current) => !current)}
                                      className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                                      aria-label={
                                        showPassword
                                          ? t('personnel.portail.connexion.masquer')
                                          : t('personnel.portail.connexion.afficher')
                                      }
                                    >
                                      {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                                    </button>
                                  </div>
                                  <PasswordMeter value={draft.password} />
                                  <FieldError id="erreur-password" message={errors.password} />
                                </div>
                                <div>
                                  <label htmlFor="draft-confirmation" className={labelClass}>
                                    {t('personnel.portail.inscription.confirmation')}
                                  </label>
                                  <input
                                    id="draft-confirmation"
                                    type={showPassword ? 'text' : 'password'}
                                    autoComplete="new-password"
                                    value={draft.confirmation}
                                    onChange={(event) => patchDraft({ confirmation: event.target.value })}
                                    placeholder={t('personnel.portail.inscription.confirmationPlaceholder')}
                                    className={inputClass}
                                    aria-invalid={Boolean(errors.confirmation) || undefined}
                                    aria-describedby={errors.confirmation ? 'erreur-confirmation' : undefined}
                                  />
                                  <FieldError id="erreur-confirmation" message={errors.confirmation} />
                                </div>
                              </div>

                              <div>
                                <p className={labelClass}>{t('personnel.portail.inscription.roleLabel')}</p>
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={t('personnel.portail.inscription.roleLabel')}>
                                  {ROLE_TYPES.map((type) => {
                                    const Icon = ROLE_ICONS[type] ?? Stethoscope
                                    const selected = selectedRole === type
                                    return (
                                      <button
                                        key={type}
                                        type="button"
                                        onClick={() => patchDraft({ typePersonnel: type })}
                                        aria-pressed={selected}
                                        className={`flex min-h-[80px] flex-col items-start gap-2 rounded-xl border p-2.5 text-left transition ${
                                          selected
                                            ? 'border-primary-500 bg-primary-50 dark:border-mint-400 dark:bg-primary-900/30'
                                            : 'border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600 dark:hover:bg-slate-800'
                                        }`}
                                      >
                                        <span
                                          className={`grid h-7 w-7 place-items-center rounded-md ${
                                            selected ? 'bg-primary-500 text-white' : 'bg-mint-100 text-primary-600 dark:bg-primary-900 dark:text-mint-300'
                                          }`}
                                        >
                                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                        </span>
                                        <span className="text-[11px] font-semibold leading-4 text-slate-700 dark:text-slate-200">
                                          {t(`personnel.annuaire.types.${type}`)}
                                        </span>
                                      </button>
                                    )
                                  })}
                                </div>
                                <p className="mt-2 min-h-10 text-[11px] leading-5 text-slate-600 dark:text-slate-400">
                                  {selectedRole
                                    ? t(`personnel.portail.inscription.roles.${selectedRole}`)
                                    : t('personnel.portail.inscription.roleAide')}
                                </p>
                                <FieldError id="erreur-role" message={errors.typePersonnel} />
                              </div>

                              <div className="flex items-center justify-between gap-3 pt-1">
                                <Link
                                  href="/personnel/connexion"
                                  className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 underline-offset-2 hover:text-primary-600 dark:hover:text-mint-300 hover:underline"
                                >
                                  {t('personnel.portail.inscription.dejaCompte')}
                                </Link>
                                <button
                                  type="button"
                                  onClick={goNext}
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 text-[13px] font-semibold text-white transition hover:bg-primary-600"
                                >
                                  {t('personnel.portail.inscription.suivant')}
                                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </motion.div>
                          ) : step === 2 ? (
                            <motion.div
                              key="etape-2"
                              initial={reducedMotion ? false : { opacity: 0, x: 10 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={reducedMotion ? undefined : { opacity: 0, x: -10 }}
                              transition={{ duration: 0.2 }}
                              className="space-y-4"
                            >
                              {centre ? (
                                <div className="rounded-xl border border-[#CFE3D9] bg-[#F4FAF7] p-4">
                                  <div className="flex items-start gap-3">
                                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white text-emerald-700">
                                      <Building2 className="h-5 w-5" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                        {t('personnel.portail.inscription.selectionne')}
                                      </p>
                                      <p className="mt-1 text-[14px] font-semibold leading-5 text-slate-950 dark:text-slate-100">{centre.nom}</p>
                                      <p className="mt-0.5 text-[11px] text-[#5E7A6E]">
                                        {[centreTypeLabel(centre.type), centre.ville].filter(Boolean).join(' · ')}
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCentre(null)
                                      setCentreQuery('')
                                      setCentres([])
                                    }}
                                    className="mt-3 text-[11px] font-semibold text-primary-600 dark:text-mint-400 underline underline-offset-2"
                                  >
                                    {t('personnel.portail.inscription.changer')}
                                  </button>
                                </div>
                              ) : (
                                <div>
                                  <label htmlFor="centre-search" className={labelClass}>
                                    {t('personnel.portail.inscription.rechercheEtablissement')}
                                  </label>
                                  <div className="relative">
                                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                                    <input
                                      id="centre-search"
                                      value={centreQuery}
                                      onChange={(event) => searchCentres(event.target.value)}
                                      placeholder={t('personnel.portail.inscription.recherchePlaceholder')}
                                      className={`${inputClass} pl-10`}
                                      autoComplete="off"
                                    />
                                  </div>

                                  {centres.length > 0 ? (
                                    <ul className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900">
                                      {centres.map((item) => (
                                        <li key={item.id}>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setCentre(item)
                                              setCentres([])
                                              setCentreQuery('')
                                              setErrors((current) => {
                                                const next = { ...current }
                                                delete next.etablissement
                                                return next
                                              })
                                            }}
                                            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800"
                                          >
                                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-mint-100 text-primary-600 dark:bg-primary-900 dark:text-mint-300">
                                              <Building2 className="h-4 w-4" aria-hidden="true" />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                              <span className="block truncate text-[13px] font-semibold text-slate-950 dark:text-slate-100">{item.nom}</span>
                                              <span className="mt-0.5 block truncate text-[11px] text-slate-600 dark:text-slate-400">
                                                {[centreTypeLabel(item.type), item.ville]
                                                  .filter(Boolean)
                                                  .join(' · ')}
                                              </span>
                                            </span>
                                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                                          </button>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : null}

                                  {searching ? (
                                    <p className="mt-2 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                      {t('personnel.commun.rechercheEnCours')}
                                    </p>
                                  ) : null}

                                  {!searching && centreQuery.trim().length >= 2 && centres.length === 0 ? (
                                    <p className="mt-2 text-[11px] leading-5 text-slate-600 dark:text-slate-400">
                                      {t('personnel.portail.inscription.aucunEtablissement')}
                                    </p>
                                  ) : null}

                                  <FieldError id="erreur-etablissement" message={errors.etablissement} />
                                </div>
                              )}

                              <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                  <label htmlFor="draft-fonction" className={labelClass}>
                                    {t('personnel.portail.inscription.fonction')}
                                  </label>
                                  <input
                                    id="draft-fonction"
                                    value={draft.fonction}
                                    onChange={(event) => patchDraft({ fonction: event.target.value })}
                                    placeholder={t('personnel.portail.inscription.fonctionPlaceholder')}
                                    className={inputClass}
                                  />
                                </div>
                                <div>
                                  <label htmlFor="draft-ordre" className={labelClass}>
                                    {t('personnel.portail.inscription.numeroOrdre')}
                                  </label>
                                  <input
                                    id="draft-ordre"
                                    value={draft.numeroOrdre}
                                    onChange={(event) => patchDraft({ numeroOrdre: event.target.value })}
                                    placeholder={t('personnel.portail.inscription.numeroOrdrePlaceholder')}
                                    className={inputClass}
                                  />
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-3 pt-1">
                                <button
                                  type="button"
                                  onClick={goPrevious}
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-[12px] font-semibold text-slate-600 dark:text-slate-300 transition hover:border-slate-300 dark:hover:border-slate-600"
                                >
                                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                                  {t('personnel.portail.inscription.precedent')}
                                </button>
                                <button
                                  type="button"
                                  onClick={goNext}
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-500 px-5 text-[13px] font-semibold text-white transition hover:bg-primary-600"
                                >
                                  {t('personnel.portail.inscription.suivant')}
                                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </motion.div>
                          ) : (
                            <motion.div
                              key="etape-3"
                              initial={reducedMotion ? false : { opacity: 0, x: 10 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={reducedMotion ? undefined : { opacity: 0, x: -10 }}
                              transition={{ duration: 0.2 }}
                              className="space-y-4"
                            >
                              <div className="text-justify rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-slate-700 dark:bg-slate-900 lg:text-left">
                                <p className="text-[11px] leading-5 text-slate-600 dark:text-slate-400">
                                  {t('personnel.portail.inscription.recap', {
                                    role: selectedRole ? t(`personnel.annuaire.types.${selectedRole}`) : '',
                                    etablissement: centre?.nom ?? '',
                                  })}
                                </p>
                              </div>

                              <div className="space-y-3">
                                {docs.map((doc, index) => (
                                  <div key={doc.key} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-900">
                                    <div className="flex items-center justify-between gap-3">
                                      <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                        {t('personnel.portail.inscription.pieceNumero', { number: index + 1 })}
                                      </p>
                                      <button
                                        type="button"
                                        onClick={() => removeDoc(doc.key)}
                                        className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-500/10 dark:hover:text-red-300"
                                        aria-label={t('personnel.portail.inscription.supprimerPiece')}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </div>

                                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                      <div>
                                        <label className="mb-1.5 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                          {t('personnel.portail.inscription.typePiece')}
                                        </label>
                                        <select
                                          value={doc.typeDocument}
                                          onChange={(event) => patchDoc(doc.key, { typeDocument: event.target.value })}
                                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-[12px] text-slate-950 outline-none focus:border-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-mint-400"
                                        >
                                          {TYPES_DOC.map((type) => (
                                            <option key={type} value={type}>
                                              {t(TYPE_DOC_KEYS[type])}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                      <div>
                                        <label className="mb-1.5 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                                          {t('personnel.portail.inscription.titrePiece')}
                                        </label>
                                        <input
                                          value={doc.titre}
                                          onChange={(event) => patchDoc(doc.key, { titre: event.target.value })}
                                          placeholder={t('personnel.portail.inscription.titrePiecePlaceholder')}
                                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-[12px] text-slate-950 outline-none placeholder:text-slate-500 focus:border-primary-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-mint-400"
                                        />
                                      </div>
                                    </div>

                                    <input
                                      ref={(element) => {
                                        fileRefs.current[doc.key] = element
                                      }}
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(event) => {
                                        pickFile(doc.key, event.target.files?.[0])
                                        event.target.value = ''
                                      }}
                                    />

                                    <div className="mt-3 flex items-center gap-3">
                                      {doc.fichierData ? (
                                         
                                        <img
                                          src={doc.fichierData}
                                          alt=""
                                          className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                                        />
                                      ) : (
                                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
                                          <FileText className="h-5 w-5" aria-hidden="true" />
                                        </span>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <p className="truncate text-[11px] font-medium text-slate-700 dark:text-slate-200">
                                          {doc.fileName || t('personnel.portail.inscription.aucunFichier')}
                                        </p>
                                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                          {doc.size > 0
                                            ? `${Math.max(1, Math.round(doc.size / 1024))} Ko`
                                            : t('personnel.portail.inscription.formatFichier')}
                                        </p>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => fileRefs.current[doc.key]?.click()}
                                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-[11px] font-semibold text-primary-600 dark:text-mint-400 transition hover:border-slate-300 dark:hover:border-slate-600"
                                      >
                                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                                        {doc.fichierData
                                          ? t('personnel.portail.inscription.remplacerFichier')
                                          : t('personnel.portail.inscription.choisirFichier')}
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>

                              <button
                                type="button"
                                onClick={addDoc}
                                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[12px] font-semibold text-primary-600 transition dark:border-slate-700 dark:bg-slate-900 dark:text-mint-300 hover:border-primary-500 hover:bg-slate-100 dark:hover:border-mint-400 dark:hover:bg-slate-800"
                              >
                                <FileText className="h-4 w-4" aria-hidden="true" />
                                {t('personnel.portail.inscription.ajouterPiece')}
                              </button>
                              <FieldError id="erreur-pieces" message={errors.pieces} />

                              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-slate-700 dark:bg-slate-900">
                                <input
                                  type="checkbox"
                                  checked={draft.consent}
                                  onChange={(event) => patchDraft({ consent: event.target.checked })}
                                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-primary-500 dark:border-slate-600"
                                />
                                <span className="text-[11px] leading-5 text-slate-600 dark:text-slate-300">
                                  {t('personnel.portail.inscription.consentement')}
                                </span>
                              </label>
                              <FieldError id="erreur-consentement" message={errors.consent} />

                              {registerError ? (
                                <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12px] leading-5 text-red-700">
                                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  {registerError}
                                </p>
                              ) : null}

                              <div className="flex items-center justify-between gap-3 pt-1">
                                <button
                                  type="button"
                                  onClick={goPrevious}
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-[12px] font-semibold text-slate-600 dark:text-slate-300 transition hover:border-slate-300 dark:hover:border-slate-600"
                                >
                                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                                  {t('personnel.portail.inscription.precedent')}
                                </button>
                                <button
                                  type="submit"
                                  disabled={registerLoading}
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-500 px-5 text-[13px] font-semibold text-white transition hover:bg-primary-600 disabled:cursor-wait disabled:opacity-70"
                                >
                                  {registerLoading ? (
                                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                                  )}
                                  {registerLoading
                                    ? t('personnel.portail.inscription.envoi')
                                    : t('personnel.portail.inscription.envoyer')}
                                </button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </form>

                      {step === 1 ? null : (
                        <p className="mt-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
                          {t('personnel.portail.inscription.confidentialite')}
                        </p>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
      </div>
    </AuthLayout>
  )
}

export default function PersonnelInscriptionPage() {
  return <PersonnelInscriptionInner />
}
