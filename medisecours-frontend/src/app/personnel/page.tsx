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
  ChevronDown,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  HeartPulse,
  Languages,
  Library,
  LoaderCircle,
  Lock,
  Mail,
  Pill,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  Upload,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import BrandLogo from '@/components/layout/BrandLogo'
import DashboardFooter from '@/components/layout/DashboardFooter'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { useToast } from '@/components/ui/Toast'
import { useAuth } from '@/hooks/useAuth'
import { useLocale } from '@/hooks/useLocale'
import { destinationForUser } from '@/lib/auth-routing'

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

const DEMO_PASSWORD = 'Demo@2026!'

const DEMO_ACCOUNTS = [
  { type: 'RECEPTIONNISTE', email: 'demo.accueil@medisecours.cm' },
  { type: 'INFIRMIER', email: 'demo.infirmiere@medisecours.cm' },
  { type: 'AIDE_SOIGNANT', email: 'demo.aidesoignant@medisecours.cm' },
  { type: 'PHARMACIEN', email: 'demo.pharmacienne@medisecours.cm' },
  { type: 'AMBULANCIER', email: 'demo.ambulancier@medisecours.cm' },
  { type: 'SAGE_FEMME', email: 'demo.sagefemme@medisecours.cm' },
  { type: 'TECHNICIEN_LABO', email: 'demo.labo@medisecours.cm' },
  { type: 'MANIPULATEUR_RADIO', email: 'demo.radio@medisecours.cm' },
  { type: 'ARCHIVISTE', email: 'demo.archiviste@medisecours.cm' },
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
  'w-full rounded-xl border border-[#D8D2C5] bg-white px-3.5 py-3 text-[14px] text-[#142B44] outline-none transition placeholder:text-[#A3ADBA] focus:border-[#1E3A5F] focus:ring-4 focus:ring-[#1E3A5F]/10 aria-[invalid=true]:border-red-400'

const labelClass = 'mb-1.5 block text-[12px] font-semibold text-[#4D5D72]'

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
  const tones = ['bg-[#DDE3EA]', 'bg-red-400', 'bg-amber-400', 'bg-emerald-500', 'bg-emerald-600']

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
      <p className={`mt-1.5 text-[11px] ${score >= 3 ? 'text-emerald-700' : 'text-[#7B889A]'}`}>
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

function PersonnelPortalInner() {
  const { t, i18n } = useTranslation()
  const { locale, setLocale } = useLocale()
  const router = useRouter()
  const toast = useToast()
  const { user, isAuthenticated, isPersonnel, mounted, login, logout } = useAuth()
  const reducedMotion = useReducedMotion()

  const [mode, setMode] = useState<'connexion' | 'inscription'>('connexion')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [demoType, setDemoType] = useState<string>('INFIRMIER')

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

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault()
    setLoginError('')
    if (!EMAIL_PATTERN.test(email.trim())) {
      setLoginError(t('personnel.portail.connexion.erreurEmail'))
      return
    }
    setLoginLoading(true)
    try {
      const connected = await login(email.trim(), password)
      if (!connected?.roles?.includes('ROLE_PERSONNEL')) {
        await logout()
        setLoginError(t('personnel.portail.connexion.erreurRole'))
        return
      }
      router.replace('/personnel/tableau-de-bord')
    } catch (error: any) {
      const detail =
        error?.response?.data?.error ??
        error?.response?.data?.detail ??
        error?.response?.data?.message
      setLoginError(typeof detail === 'string' && detail.trim() ? detail : t('personnel.portail.connexion.erreur'))
    } finally {
      setLoginLoading(false)
    }
  }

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

  const switchMode = (nextMode: 'connexion' | 'inscription') => {
    setMode(nextMode)
    setLoginError('')
    setRegisterError('')
    setErrors({})
    if (nextMode === 'inscription' && docs.length === 0) addDoc()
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
      const detail = error?.response?.data?.error ?? error?.response?.data?.detail
      setRegisterError(typeof detail === 'string' && detail.trim() ? detail : t('personnel.portail.inscription.erreur'))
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
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F0E8]">
        <LoadingSpinner label={t('personnel.layout.chargement')} />
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-[#F4F0E8] text-[#142B44]">
      <div className="mx-auto flex min-h-dvh w-full max-w-[1680px] flex-col lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <aside className="relative hidden overflow-hidden bg-[#0B1A33] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'linear-gradient(135deg, rgba(16,185,129,0.14) 0%, transparent 52%), linear-gradient(315deg, rgba(56,130,190,0.16) 0%, transparent 48%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.05]"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,.8) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.8) 1px, transparent 1px)',
              backgroundSize: '56px 56px',
            }}
          />

          <div className="relative flex h-full flex-col px-10 py-9 xl:px-14 xl:py-11">
            <Link
              href="/"
              aria-label={t('personnel.portail.retourSite')}
              className="inline-flex w-fit items-center rounded-xl bg-white px-3.5 py-2 shadow-[0_14px_40px_rgba(0,0,0,0.22)] transition hover:bg-white/95"
            >
              <BrandLogo size="md" priority />
            </Link>

            <div className="mt-14 max-w-[540px] xl:mt-20">
              <p className="text-[12px] font-semibold text-emerald-200/85">
                {t('personnel.portail.eyebrow')}
              </p>
              <h1 className="mt-4 font-display text-[2.6rem] font-bold leading-[1.06] tracking-[-0.035em] text-white xl:text-[3.1rem]">
                {t('personnel.portail.titre')}
              </h1>
              <p className="mt-5 max-w-[470px] text-[14px] leading-7 text-white/62">
                {t('personnel.portail.intro')}
              </p>
            </div>

            <ul className="mt-10 space-y-5">
              {[
                { icon: ClipboardList, base: 'dossier' },
                { icon: ShieldCheck, base: 'signature' },
                { icon: UserRound, base: 'equipe' },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <li key={item.base} className="flex gap-3.5">
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/12 bg-white/[0.06] text-emerald-200">
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-white/92">
                        {t(`personnel.portail.points.${item.base}.titre`)}
                      </p>
                      <p className="mt-1 max-w-[420px] text-[12px] leading-5 text-white/50">
                        {t(`personnel.portail.points.${item.base}.texte`)}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>

            <div className="mt-auto pt-10">
              <p className="text-[11px] font-medium text-white/45">
                {t('personnel.portail.circuit.label')}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-[11px] font-medium text-white/62">
                {['accueil', 'soins', 'plateau', 'pharmacie', 'dossiers'].map((stepName, index) => (
                  <span key={stepName} className="inline-flex items-center gap-2">
                    {index > 0 ? <span className="h-px w-4 bg-white/20" aria-hidden="true" /> : null}
                    <span className="rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1">
                      {t(`personnel.portail.circuit.${stepName}`)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </aside>

        <main className="flex min-h-dvh min-w-0 flex-col">
          <header className="flex h-16 items-center gap-3 border-b border-[#E2DDD1] bg-[#FBFAF6]/90 px-4 backdrop-blur-xl sm:px-8 lg:border-b-0 lg:bg-transparent">
            <Link href="/" aria-label={t('personnel.portail.retourSite')} className="lg:hidden">
              <BrandLogo size="sm" priority />
            </Link>
            <div className="ml-auto flex items-center gap-1.5">
              <Link
                href="/personnels"
                className="hidden min-h-9 items-center rounded-full px-3 text-[12px] font-semibold text-[#51617A] transition hover:bg-[#EAE5DA] hover:text-[#1E3A5F] sm:inline-flex"
              >
                {t('personnel.portail.annuaire')}
              </Link>
              <button
                type="button"
                onClick={() => setLocale(locale === 'fr' ? 'en' : 'fr')}
                className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold text-[#51617A] transition hover:bg-[#EAE5DA]"
                aria-label={t('personnel.portail.changerLangue')}
              >
                <Languages className="h-4 w-4" aria-hidden="true" />
                {locale}
              </button>
              <Link
                href="/"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#D8D2C5] bg-white px-3.5 text-[12px] font-semibold text-[#1E3A5F] transition hover:border-[#BFC8D4]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{t('personnel.portail.retourSite')}</span>
              </Link>
            </div>
          </header>

          <div className="flex flex-1 items-center justify-center px-4 py-7 sm:px-8 sm:py-10">
            <div className="w-full max-w-[560px]">
              <div className="rounded-[1.6rem] border border-[#E1DCD0] bg-[#FBFAF6] p-5 shadow-[0_28px_80px_-56px_rgba(15,35,58,0.55)] sm:p-7">
                <div
                  className="relative grid grid-cols-2 gap-1 rounded-xl border border-[#E4DED2] bg-[#F1ECE2] p-1"
                  role="tablist"
                  aria-label={t('personnel.portail.eyebrow')}
                >
                  {[
                    { key: 'connexion' as const, label: t('personnel.portail.connexion.onglet') },
                    { key: 'inscription' as const, label: t('personnel.portail.inscription.onglet') },
                  ].map((item) => {
                    const active = mode === item.key
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => switchMode(item.key)}
                        className={`relative z-10 min-h-10 rounded-lg px-3 text-[12px] font-semibold transition ${
                          active ? 'text-[#0F2C52]' : 'text-[#6B788B] hover:text-[#1E3A5F]'
                        }`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="portail-tab"
                            className="absolute inset-0 -z-10 rounded-lg bg-white shadow-[0_2px_10px_rgba(15,35,58,0.08)]"
                            transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                          />
                        ) : null}
                        {item.label}
                      </button>
                    )
                  })}
                </div>

                <AnimatePresence mode="wait" initial={false}>
                  {mode === 'connexion' ? (
                    <motion.div key="connexion" {...reveal}>
                      <div className="mt-6">
                        <h2 className="font-display text-[1.55rem] font-bold tracking-[-0.02em] text-[#0F2C52]">
                          {t('personnel.portail.connexion.titre')}
                        </h2>
                        <p className="mt-1.5 text-[13px] leading-6 text-[#6B7C93]">
                          {t('personnel.portail.connexion.intro')}
                        </p>
                      </div>

                      <form onSubmit={handleLogin} className="mt-6 space-y-4" noValidate>
                        <div>
                          <label htmlFor="portail-email" className={labelClass}>
                            {t('personnel.portail.connexion.email')}
                          </label>
                          <div className="relative">
                            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A0AF]" aria-hidden="true" />
                            <input
                              id="portail-email"
                              type="email"
                              autoComplete="email"
                              required
                              value={email}
                              onChange={(event) => setEmail(event.target.value)}
                              placeholder={t('personnel.portail.connexion.emailPlaceholder')}
                              className={`${inputClass} pl-10`}
                              aria-invalid={Boolean(loginError) || undefined}
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-baseline justify-between gap-3">
                            <label htmlFor="portail-password" className={labelClass}>
                              {t('personnel.portail.connexion.motDePasse')}
                            </label>
                            <Link
                              href="/forgot-password"
                              className="text-[11px] font-semibold text-[#1E3A5F] underline-offset-2 hover:underline"
                            >
                              {t('personnel.portail.connexion.oublie')}
                            </Link>
                          </div>
                          <div className="relative">
                            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A0AF]" aria-hidden="true" />
                            <input
                              id="portail-password"
                              type={showPassword ? 'text' : 'password'}
                              autoComplete="current-password"
                              required
                              value={password}
                              onChange={(event) => setPassword(event.target.value)}
                              placeholder={t('personnel.portail.connexion.motDePassePlaceholder')}
                              className={`${inputClass} pl-10 pr-11`}
                              aria-invalid={Boolean(loginError) || undefined}
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((current) => !current)}
                              className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[#8A97A8] transition hover:bg-[#F1ECE2] hover:text-[#1E3A5F]"
                              aria-label={
                                showPassword
                                  ? t('personnel.portail.connexion.masquer')
                                  : t('personnel.portail.connexion.afficher')
                              }
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                            </button>
                          </div>
                        </div>

                        {loginError ? (
                          <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12px] leading-5 text-red-700">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {loginError}
                          </p>
                        ) : null}

                        <button
                          type="submit"
                          disabled={loginLoading}
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-4 text-[13px] font-semibold text-white shadow-[0_12px_28px_-16px_rgba(30,58,95,0.9)] transition hover:bg-[#142B44] disabled:cursor-wait disabled:opacity-70"
                        >
                          {loginLoading ? (
                            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          )}
                          {loginLoading
                            ? t('personnel.portail.connexion.chargement')
                            : t('personnel.portail.connexion.seConnecter')}
                        </button>
                      </form>

                      <details className="group mt-5 rounded-xl border border-[#E4DED2] bg-[#F6F2EA] px-3.5 py-3">
                        <summary className="flex cursor-pointer list-none items-center gap-2 text-[12px] font-semibold text-[#4D5D72] [&::-webkit-details-marker]:hidden">
                          <ShieldCheck className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                          {t('personnel.portail.connexion.demoTitre')}
                          <ChevronDown className="ml-auto h-4 w-4 text-[#8A97A8] transition group-open:rotate-180" aria-hidden="true" />
                        </summary>
                        <div className="mt-3 border-t border-[#E4DED2] pt-3">
                          <p className="text-[11px] leading-5 text-[#6B7C93]">
                            {t('personnel.portail.connexion.demoAide')}{' '}
                            <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#1E3A5F]">
                              {DEMO_PASSWORD}
                            </code>
                          </p>
                          <div className="mt-3 flex gap-2">
                            <select
                              value={demoType}
                              onChange={(event) => setDemoType(event.target.value)}
                              aria-label={t('personnel.portail.connexion.demoChoisir')}
                              className="min-w-0 flex-1 rounded-lg border border-[#D8D2C5] bg-white px-2.5 py-2 text-[12px] font-medium text-[#142B44] outline-none focus:border-[#1E3A5F]"
                            >
                              {DEMO_ACCOUNTS.map((account) => (
                                <option key={account.type} value={account.type}>
                                  {t(`personnel.annuaire.types.${account.type}`)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                const account = DEMO_ACCOUNTS.find((item) => item.type === demoType)
                                if (!account) return
                                setEmail(account.email)
                                setPassword(DEMO_PASSWORD)
                                setLoginError('')
                              }}
                              className="shrink-0 rounded-lg border border-[#1E3A5F] bg-white px-3 py-2 text-[12px] font-semibold text-[#1E3A5F] transition hover:bg-[#1E3A5F] hover:text-white"
                            >
                              {t('personnel.portail.connexion.demoRemplir')}
                            </button>
                          </div>
                          <p className="mt-2 text-[10px] leading-4 text-[#98A3B1]">
                            {t('personnel.portail.connexion.demoNote')}
                          </p>
                        </div>
                      </details>

                      <p className="mt-5 text-center text-[12px] text-[#6B7C93]">
                        {t('personnel.portail.connexion.pasDeCompte')}{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('inscription')}
                          className="font-semibold text-[#1E3A5F] underline underline-offset-2"
                        >
                          {t('personnel.portail.connexion.creerCompte')}
                        </button>
                      </p>
                    </motion.div>
                  ) : registerDone ? (
                    <motion.div key="succes" {...reveal} className="py-3 text-center">
                      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-700 ring-8 ring-emerald-50/60">
                        <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
                      </span>
                      <h2 className="mt-5 font-display text-[1.5rem] font-bold tracking-[-0.02em] text-[#0F2C52]">
                        {t('personnel.portail.inscription.succesTitre')}
                      </h2>
                      <p className="mx-auto mt-2 max-w-[420px] text-[13px] leading-6 text-[#6B7C93]">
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
                          <li key={key} className="flex items-start gap-3 rounded-xl border border-[#E4DED2] bg-white px-3.5 py-3">
                            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#EAF0F7] text-[10px] font-bold text-[#1E3A5F]">
                              {index + 1}
                            </span>
                            <span className="text-[12px] leading-5 text-[#4D5D72]">
                              {t(`personnel.portail.inscription.${key}`)}
                            </span>
                          </li>
                        ))}
                      </ol>

                      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
                        <button
                          type="button"
                          onClick={() => {
                            setRegisterDone(false)
                            setMode('connexion')
                            setEmail(draft.email)
                            setPassword('')
                            setStep(1)
                          }}
                          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 text-[13px] font-semibold text-white transition hover:bg-[#142B44]"
                        >
                          {t('personnel.portail.inscription.retourConnexion')}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <Link
                          href="/personnels"
                          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#D8D2C5] bg-white px-5 text-[13px] font-semibold text-[#1E3A5F] transition hover:border-[#BFC8D4]"
                        >
                          {t('personnel.portail.annuaire')}
                        </Link>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div key="inscription" {...reveal}>
                      <div className="mt-6 flex items-start justify-between gap-3">
                        <div>
                          <h2 className="font-display text-[1.55rem] font-bold tracking-[-0.02em] text-[#0F2C52]">
                            {t('personnel.portail.inscription.titre')}
                          </h2>
                          <p className="mt-1.5 max-w-[430px] text-[13px] leading-6 text-[#6B7C93]">
                            {t('personnel.portail.inscription.intro')}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full border border-[#DDE3EA] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#6B7C93]">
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
                                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold transition ${
                                  done
                                    ? 'bg-emerald-600 text-white'
                                    : active
                                      ? 'bg-[#1E3A5F] text-white'
                                      : 'border border-[#D8D2C5] bg-white text-[#8A97A8]'
                                }`}
                              >
                                {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : item.number}
                              </span>
                              <span
                                className={`hidden truncate text-[11px] font-semibold sm:block ${
                                  active ? 'text-[#1E3A5F]' : 'text-[#8A97A8]'
                                }`}
                              >
                                {item.label}
                              </span>
                              {index < 2 ? (
                                <span
                                  className={`ml-auto h-px min-w-3 flex-1 ${done ? 'bg-emerald-500' : 'bg-[#DFD9CC]'}`}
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
                                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A0AF]" aria-hidden="true" />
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
                                      className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[#8A97A8] transition hover:bg-[#F1ECE2]"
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
                                  {DEMO_ACCOUNTS.map((account) => {
                                    const Icon = ROLE_ICONS[account.type] ?? Stethoscope
                                    const selected = selectedRole === account.type
                                    return (
                                      <button
                                        key={account.type}
                                        type="button"
                                        onClick={() => patchDraft({ typePersonnel: account.type })}
                                        aria-pressed={selected}
                                        className={`flex min-h-[78px] flex-col items-start gap-2 rounded-xl border p-2.5 text-left transition ${
                                          selected
                                            ? 'border-[#1E3A5F] bg-[#EDF2F8] shadow-[inset_0_0_0_1px_#1E3A5F]'
                                            : 'border-[#E1DCD0] bg-white hover:border-[#B9C7D8] hover:bg-[#F8FAFC]'
                                        }`}
                                      >
                                        <span
                                          className={`grid h-7 w-7 place-items-center rounded-md ${
                                            selected ? 'bg-[#1E3A5F] text-white' : 'bg-[#EEF2F6] text-[#1E3A5F]'
                                          }`}
                                        >
                                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                        </span>
                                        <span className="text-[11px] font-semibold leading-4 text-[#26384F]">
                                          {t(`personnel.annuaire.types.${account.type}`)}
                                        </span>
                                      </button>
                                    )
                                  })}
                                </div>
                                <p className="mt-2 min-h-10 text-[11px] leading-5 text-[#7B889A]">
                                  {selectedRole
                                    ? t(`personnel.portail.inscription.roles.${selectedRole}`)
                                    : t('personnel.portail.inscription.roleAide')}
                                </p>
                                <FieldError id="erreur-role" message={errors.typePersonnel} />
                              </div>

                              <div className="flex items-center justify-between gap-3 pt-1">
                                <button
                                  type="button"
                                  onClick={() => switchMode('connexion')}
                                  className="text-[11px] font-semibold text-[#6B7C93] underline-offset-2 hover:text-[#1E3A5F] hover:underline"
                                >
                                  {t('personnel.portail.inscription.dejaCompte')}
                                </button>
                                <button
                                  type="button"
                                  onClick={goNext}
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 text-[13px] font-semibold text-white transition hover:bg-[#142B44]"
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
                                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white text-emerald-700 shadow-sm">
                                      <Building2 className="h-5 w-5" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                        {t('personnel.portail.inscription.selectionne')}
                                      </p>
                                      <p className="mt-1 text-[14px] font-semibold leading-5 text-[#142B44]">{centre.nom}</p>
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
                                    className="mt-3 text-[11px] font-semibold text-[#1E3A5F] underline underline-offset-2"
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
                                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A0AF]" aria-hidden="true" />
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
                                    <ul className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-[#E1DCD0] bg-white p-1">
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
                                            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-[#F4F7FA]"
                                          >
                                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#EEF2F6] text-[#1E3A5F]">
                                              <Building2 className="h-4 w-4" aria-hidden="true" />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                              <span className="block truncate text-[13px] font-semibold text-[#142B44]">{item.nom}</span>
                                              <span className="mt-0.5 block truncate text-[11px] text-[#7B889A]">
                                                {[centreTypeLabel(item.type), item.ville]
                                                  .filter(Boolean)
                                                  .join(' · ')}
                                              </span>
                                            </span>
                                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#B2BCC9]" aria-hidden="true" />
                                          </button>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : null}

                                  {searching ? (
                                    <p className="mt-2 flex items-center gap-2 text-[11px] text-[#7B889A]">
                                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                      {t('personnel.commun.rechercheEnCours')}
                                    </p>
                                  ) : null}

                                  {!searching && centreQuery.trim().length >= 2 && centres.length === 0 ? (
                                    <p className="mt-2 text-[11px] leading-5 text-[#7B889A]">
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
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D8D2C5] bg-white px-4 text-[12px] font-semibold text-[#51617A] transition hover:border-[#BFC8D4]"
                                >
                                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                                  {t('personnel.portail.inscription.precedent')}
                                </button>
                                <button
                                  type="button"
                                  onClick={goNext}
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 text-[13px] font-semibold text-white transition hover:bg-[#142B44]"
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
                              <div className="rounded-xl border border-[#E1DCD0] bg-[#F8F6F0] px-3.5 py-3">
                                <p className="text-[11px] leading-5 text-[#6B7C93]">
                                  {t('personnel.portail.inscription.recap', {
                                    role: selectedRole ? t(`personnel.annuaire.types.${selectedRole}`) : '',
                                    etablissement: centre?.nom ?? '',
                                  })}
                                </p>
                              </div>

                              <div className="space-y-3">
                                {docs.map((doc, index) => (
                                  <div key={doc.key} className="rounded-xl border border-[#E1DCD0] bg-white p-3.5">
                                    <div className="flex items-center justify-between gap-3">
                                      <p className="text-[11px] font-semibold text-[#4D5D72]">
                                        {t('personnel.portail.inscription.pieceNumero', { number: index + 1 })}
                                      </p>
                                      <button
                                        type="button"
                                        onClick={() => removeDoc(doc.key)}
                                        className="grid h-7 w-7 place-items-center rounded-lg text-[#9AA5B4] transition hover:bg-red-50 hover:text-red-600"
                                        aria-label={t('personnel.portail.inscription.supprimerPiece')}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </div>

                                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                      <div>
                                        <label className="mb-1.5 block text-[11px] font-semibold text-[#6B7C93]">
                                          {t('personnel.portail.inscription.typePiece')}
                                        </label>
                                        <select
                                          value={doc.typeDocument}
                                          onChange={(event) => patchDoc(doc.key, { typeDocument: event.target.value })}
                                          className="w-full rounded-lg border border-[#D8D2C5] bg-white px-2.5 py-2.5 text-[12px] text-[#142B44] outline-none focus:border-[#1E3A5F]"
                                        >
                                          {TYPES_DOC.map((type) => (
                                            <option key={type} value={type}>
                                              {t(TYPE_DOC_KEYS[type])}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                      <div>
                                        <label className="mb-1.5 block text-[11px] font-semibold text-[#6B7C93]">
                                          {t('personnel.portail.inscription.titrePiece')}
                                        </label>
                                        <input
                                          value={doc.titre}
                                          onChange={(event) => patchDoc(doc.key, { titre: event.target.value })}
                                          placeholder={t('personnel.portail.inscription.titrePiecePlaceholder')}
                                          className="w-full rounded-lg border border-[#D8D2C5] bg-white px-2.5 py-2.5 text-[12px] text-[#142B44] outline-none placeholder:text-[#A3ADBA] focus:border-[#1E3A5F]"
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
                                        // eslint-disable-next-line @next/next/no-img-element -- aperçu local d'une pièce téléversée
                                        <img
                                          src={doc.fichierData}
                                          alt=""
                                          className="h-11 w-11 shrink-0 rounded-lg border border-[#E1DCD0] object-cover"
                                        />
                                      ) : (
                                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-[#F1ECE2] text-[#8A97A8]">
                                          <FileText className="h-5 w-5" aria-hidden="true" />
                                        </span>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <p className="truncate text-[11px] font-medium text-[#4D5D72]">
                                          {doc.fileName || t('personnel.portail.inscription.aucunFichier')}
                                        </p>
                                        <p className="mt-0.5 text-[10px] text-[#98A3B1]">
                                          {doc.size > 0
                                            ? `${Math.max(1, Math.round(doc.size / 1024))} Ko`
                                            : t('personnel.portail.inscription.formatFichier')}
                                        </p>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => fileRefs.current[doc.key]?.click()}
                                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#D8D2C5] bg-white px-2.5 py-2 text-[11px] font-semibold text-[#1E3A5F] transition hover:border-[#BFC8D4]"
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
                                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#CFC8B9] bg-white/60 text-[12px] font-semibold text-[#1E3A5F] transition hover:border-[#1E3A5F] hover:bg-white"
                              >
                                <FileText className="h-4 w-4" aria-hidden="true" />
                                {t('personnel.portail.inscription.ajouterPiece')}
                              </button>
                              <FieldError id="erreur-pieces" message={errors.pieces} />

                              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E1DCD0] bg-[#F8F6F0] px-3.5 py-3">
                                <input
                                  type="checkbox"
                                  checked={draft.consent}
                                  onChange={(event) => patchDraft({ consent: event.target.checked })}
                                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#C9C2B4] accent-[#1E3A5F]"
                                />
                                <span className="text-[11px] leading-5 text-[#5D6C80]">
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
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D8D2C5] bg-white px-4 text-[12px] font-semibold text-[#51617A] transition hover:border-[#BFC8D4]"
                                >
                                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                                  {t('personnel.portail.inscription.precedent')}
                                </button>
                                <button
                                  type="submit"
                                  disabled={registerLoading}
                                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1E3A5F] px-5 text-[13px] font-semibold text-white transition hover:bg-[#142B44] disabled:cursor-wait disabled:opacity-70"
                                >
                                  {registerLoading ? (
                                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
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
                        <p className="mt-4 text-center text-[11px] text-[#98A3B1]">
                          {t('personnel.portail.inscription.confidentialite')}
                        </p>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          <DashboardFooter />
        </main>
      </div>
    </div>
  )
}

export default function PersonnelPortalPage() {
  return <PersonnelPortalInner />
}
