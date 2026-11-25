'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { GoogleLogin } from '@react-oauth/google'
import {
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Camera,
  Check,
  Circle,
  Clock3,
  Eye,
  EyeOff,
  FileText,
  HeartPulse,
  Hospital,
  LoaderCircle,
  Lock,
  Mail,
  RefreshCw,
  Stethoscope,
  Building2,
  UploadCloud,
  User,
  WifiOff,
} from 'lucide-react'
import AuthLayout from '../../components/auth/AuthLayout'

const GOOGLE_ENABLED = Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID)
import EstablishmentSelector, {
  type EstablishmentChoice,
} from '../../components/auth/EstablishmentSelector'
import CameroonGeographyFields, { type GeographyValue } from '../../components/auth/CameroonGeographyFields'
import QuartierAutocomplete from '../../components/auth/QuartierAutocomplete'
import PhoneField from '../../components/forms/PhoneField'
import { checkPhone, type CountryCode } from '../../lib/phone'
import EstablishmentLogo from '../../components/ui/EstablishmentLogo'
import CatalogueSelect from '../../components/ui/CatalogueSelect'
import { useBackendStatus } from '../../hooks/useBackendStatus'
import { useMedicalCatalogue } from '../../hooks/useMedicalCatalogue'

import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { destinationForUser } from '../../lib/auth-routing'
import { removeImageBackground } from '../../lib/imageBackground'
import { useTranslation } from 'react-i18next'

import { apiErrorMessage } from '../../lib/apiError'
type AccountType = 'patient' | 'medecin' | 'etablissement'
type IdentityDocumentType = 'CNI' | 'PASSPORT'

type RegisterForm = {
  email: string
  password: string
  confirmPassword: string
  nom: string
  prenom: string
  telephone: string
  quartier: string
  groupeSanguin: string
  allergies: string
  contactsUrgence: string
  specialite: string
  numeroOrdre: string
  etablissementNom: string
  fonction: string
  region: string
  regionCode: string
  departement: string
  departementCode: string
  arrondissement: string
  arrondissementCode: string
  latitude?: number
  longitude?: number
  /** Déclaration de grossesse faite à l'inscription (patientes uniquement). */
  enceinteActuellement: boolean
  /** Date des dernières règles estimée (optionnelle), format AAAA-MM-JJ. */
  ddrEnceinte: string
}

type FieldErrors = Partial<Record<
  keyof RegisterForm | 'terms' | 'type' | 'typePieceIdentite' | 'pieceIdentite' | 'pieceIdentiteVerso' | 'photoVerification' | 'geography',
  string
>>

const emptyForm: RegisterForm = {
  email: '',
  password: '',
  confirmPassword: '',
  nom: '',
  prenom: '',
  telephone: '',
  quartier: '',
  groupeSanguin: '',
  allergies: '',
  contactsUrgence: '',
  specialite: '',
  numeroOrdre: '',
  etablissementNom: '',
  fonction: '',
  region: '',
  regionCode: '',
  departement: '',
  departementCode: '',
  arrondissement: '',
  arrondissementCode: '',
  enceinteActuellement: false,
  ddrEnceinte: '',
}

const steps = ['visitor.register.stepProfile', 'visitor.register.stepIdentity', 'visitor.register.stepDetails']
const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/
const maxIdentityFileSize = 5 * 1024 * 1024
const inputClass =
  'auth-field min-h-12 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 aria-invalid:border-red-500 aria-invalid:ring-4 aria-invalid:ring-red-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-mint-400 dark:focus:bg-slate-900 dark:aria-invalid:border-red-400'

function isValidPhone(value: string, country: CountryCode) {
  return checkPhone(value, country).state !== 'invalid'
}

function isValidOrderNumber(value: string) {
  return /^[A-Za-z0-9][A-Za-z0-9 ./_-]{3,49}$/.test(value.trim())
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('read-failed'))
      }
    }
    reader.onerror = () => reject(reader.error ?? new Error('read-failed'))
    reader.readAsDataURL(file)
  })
}

export default function RegisterPage() {
  const { specialities, bloodGroups } = useMedicalCatalogue()
  const [step, setStep] = useState(0)
  const [type, setType] = useState<AccountType | null>(null)
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('CM')
  const [form, setForm] = useState<RegisterForm>(emptyForm)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [typePieceIdentite, setTypePieceIdentite] = useState<IdentityDocumentType>('CNI')
  const [pieceIdentite, setPieceIdentite] = useState<File | null>(null)
  const [pieceIdentiteVerso, setPieceIdentiteVerso] = useState<File | null>(null)
  const [photoVerification, setPhotoVerification] = useState<File | null>(null)
  const [establishmentChoice, setEstablishmentChoice] = useState<EstablishmentChoice | null>(null)
  const [medecinEtablissement, setMedecinEtablissement] = useState<EstablishmentChoice | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [logoProcessing, setLogoProcessing] = useState(false)
  const [logoError, setLogoError] = useState<string | undefined>(undefined)
  const { register, loginWithGoogle } = useAuth()
  const { t } = useTranslation()
  const toast = useToast()
  const router = useRouter()
  const reducedMotion = useReducedMotion()
  // Sonde de disponibilité du backend : un backend injoignable est la cause
  // n°1 du toast « service indisponible ». On l'affiche comme une bannière
  // explicite avec nouvel essai au lieu d'un échec muet à l'envoi.
  const { backendStatus, setBackendStatus, checkBackend } = useBackendStatus()
  const geography: GeographyValue = {
    region: form.region,
    regionCode: form.regionCode,
    departement: form.departement,
    departementCode: form.departementCode,
    arrondissement: form.arrondissement,
    arrondissementCode: form.arrondissementCode,
    latitude: form.latitude,
    longitude: form.longitude,
  }

  const setGeography = (next: GeographyValue) => {
    setForm((current) => ({ ...current, ...next }))
    if (type === 'etablissement' && establishmentChoice?.mode === 'manual') {
      setEstablishmentChoice({
        mode: 'manual',
        establishment: {
          ...establishmentChoice.establishment,
          region: next.region,
          regionCode: next.regionCode,
          departement: next.departement,
          departementCode: next.departementCode,
          arrondissement: next.arrondissement,
          arrondissementCode: next.arrondissementCode,
          latitude: next.latitude,
          longitude: next.longitude,
        },
      })
    }
  }

  const setField = (key: keyof RegisterForm) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value
    setForm((current) => ({ ...current, [key]: nextValue }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
    // Revalide la confirmation en temps réel pendant la frappe du mot de passe.
    if (key === 'password' && form.confirmPassword) {
      setErrors((current) => ({
        ...current,
        confirmPassword: nextValue === form.confirmPassword ? undefined : t('visitor.register.errPasswordMatch'),
      }))
    }
  }

  const validateField = (key: keyof RegisterForm) => {
    let error: string | undefined
    const value = String(form[key] ?? '').trim()

    if (key === 'prenom' && value.length < 2) error = t('visitor.register.errFirstName')
    if (key === 'nom' && value.length < 2) error = t('visitor.register.errLastName')
    if (key === 'email' && !/^\S+@\S+\.\S+$/.test(value)) error = t('visitor.register.errEmailFormat')
    if (key === 'password' && !passwordPattern.test(form.password)) {
      error = t('visitor.register.errPasswordCriteria')
    }
    if (key === 'confirmPassword' && form.confirmPassword !== form.password) {
      error = t('visitor.register.errPasswordMatch')
    }
    if (key === 'telephone' && !isValidPhone(value, phoneCountry)) {
      error = t('visitor.register.errPhone')
    }
    if (key === 'groupeSanguin' && value && !/^(A|B|AB|O)[+-]$/i.test(value)) {
      error = t('visitor.register.errBloodGroup')
    }
    if (key === 'specialite' && type === 'medecin' && value.length < 2) {
      error = t('visitor.register.errSpeciality')
    }
    if (key === 'numeroOrdre' && type === 'medecin' && !isValidOrderNumber(value)) {
      error = t('visitor.register.errOrderNumber')
    }

    setErrors((current) => ({ ...current, [key]: error }))
    return !error
  }

  const passwordChecks = [
    { label: t('visitor.register.pwMinLength'), valid: form.password.length >= 8 },
    { label: t('visitor.register.pwUppercase'), valid: /[A-Z]/.test(form.password) },
    { label: t('visitor.register.pwLowercase'), valid: /[a-z]/.test(form.password) },
    { label: t('visitor.register.pwDigit'), valid: /\d/.test(form.password) },
    { label: t('visitor.register.pwSymbol'), valid: /[\W_]/.test(form.password) },
  ]

  const validateIdentity = () => {
    const nextErrors: FieldErrors = {}

    if (form.prenom.trim().length < 2) nextErrors.prenom = t('visitor.register.errFirstName')
    if (form.nom.trim().length < 2) nextErrors.nom = t('visitor.register.errLastName')
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) nextErrors.email = t('visitor.register.errEmailFormat')
    if (!passwordPattern.test(form.password)) {
      nextErrors.password = t('visitor.register.errPasswordCriteria')
    }
    if (form.confirmPassword !== form.password) {
      nextErrors.confirmPassword = t('visitor.register.errPasswordMatch')
    }
    if (!acceptedTerms) nextErrors.terms = t('visitor.register.errTerms')

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const validateDetails = () => {
    const nextErrors: FieldErrors = {}

    if (type === 'medecin') {
      if (form.specialite.trim().length < 2) {
        nextErrors.specialite = t('visitor.register.errSpeciality')
      }
      if (!isValidOrderNumber(form.numeroOrdre)) {
        nextErrors.numeroOrdre = t('visitor.register.errOrderNumber')
      }
      if (!pieceIdentite) {
        nextErrors.pieceIdentite = typePieceIdentite === 'CNI'
          ? t('visitor.register.errCniFront')
          : t('visitor.register.errPassportPage')
      }
      if (typePieceIdentite === 'CNI' && !pieceIdentiteVerso) {
        nextErrors.pieceIdentiteVerso = t('visitor.register.errCniBack')
      }
      if (!photoVerification) {
        nextErrors.photoVerification = t('visitor.register.errFacePhoto')
      }
    }

    if (type === 'etablissement') {
      if (!establishmentChoice) {
        nextErrors.etablissementNom = t('visitor.register.errEstablishmentSelection')
      } else if (establishmentChoice.mode === 'manual') {
        const manual = establishmentChoice.establishment
        if (
          manual.nom.trim().length < 2 ||
          manual.adresse.trim().length < 5 ||
          manual.ville.trim().length < 2 ||
          !manual.region ||
          !manual.departement ||
          !manual.arrondissement
        ) {
          nextErrors.etablissementNom = t('visitor.register.errManualEstablishment')
        }
      }
    }

    if (!isValidPhone(form.telephone, phoneCountry)) {
      nextErrors.telephone = t('visitor.register.errPhone')
    }

    if (!form.regionCode || !form.departementCode || !form.arrondissementCode) {
      nextErrors.geography = t('visitor.register.errGeography')
    }

    if (form.groupeSanguin.trim() && !/^(A|B|AB|O)[+-]$/i.test(form.groupeSanguin.trim())) {
      nextErrors.groupeSanguin = t('visitor.register.errBloodGroupFormat')
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const chooseType = (accountType: AccountType) => {
    setType(accountType)
    setErrors({})
    setLogoPreview(null)
    setLogoError(undefined)
    setLogoProcessing(false)
    setStep(1)
  }

  const selectIdentityFile = (
    field: 'pieceIdentite' | 'pieceIdentiteVerso' | 'photoVerification',
    file: File | undefined,
  ) => {
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']

    if (!allowedTypes.includes(file.type)) {
      setErrors((current) => ({
        ...current,
        [field]: t('visitor.register.errImageType'),
      }))
      return
    }
    if (file.size > maxIdentityFileSize) {
      setErrors((current) => ({ ...current, [field]: t('visitor.register.errFileTooLarge') }))
      return
    }

    if (field === 'pieceIdentite') setPieceIdentite(file)
    else if (field === 'pieceIdentiteVerso') setPieceIdentiteVerso(file)
    else setPhotoVerification(file)
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  const selectLogoFile = async (file: File | undefined) => {
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      setLogoError(t('visitor.register.errLogoType'))
      return
    }
    if (file.size > 6 * 1024 * 1024) {
      setLogoError(t('visitor.register.errLogoTooLarge'))
      return
    }

    setLogoProcessing(true)
    setLogoError(undefined)
    try {
      // Le fond est retiré avant l'envoi : le logo créé à l'inscription est
      // déjà propre et s'affiche de la même manière sur tous les écrans.
      const dataUrl = await removeImageBackground(file, {
        tolerance: 42,
        maxDimension: 900,
        padding: 0.06,
        feather: 1.2,
      })
      setLogoPreview(dataUrl)
    } catch {
      try {
        setLogoPreview(await readFileAsDataUrl(file))
      } catch {
        setLogoError(t('visitor.register.errLogoProcessing'))
      }
    } finally {
      setLogoProcessing(false)
    }
  }

  const next = () => {
    if (step === 1 && !validateIdentity()) return
    setErrors({})
    setStep((current) => Math.min(current + 1, 2))
  }

  const back = () => {
    setErrors({})
    setStep((current) => Math.max(current - 1, 0))
  }

  const handleSubmit = async () => {
    if (!type || !validateDetails()) return
    if (backendStatus === 'down') {
      toast.error(t('visitor.register.toastServiceDown'))
      return
    }

    setLoading(true)
    try {
      const common = {
        email: form.email.trim().toLowerCase(),
        password: form.password,
        type,
        nom: form.nom.trim(),
        prenom: form.prenom.trim(),
      }

      const payload =
        type === 'patient'
          ? {
              ...common,
              telephone: form.telephone.trim(),
              quartier: form.quartier.trim(),
              region: form.region,
              regionCode: form.regionCode,
              departement: form.departement,
              departementCode: form.departementCode,
              arrondissement: form.arrondissement,
              arrondissementCode: form.arrondissementCode,
              latitude: form.latitude,
              longitude: form.longitude,
              groupeSanguin: form.groupeSanguin.trim().toUpperCase(),
              allergies: form.allergies.trim(),
              contactsUrgence: form.contactsUrgence.trim(),
              grossesseDeclaree: form.enceinteActuellement,
              grossesseDeclareeDdr: form.enceinteActuellement && form.ddrEnceinte ? form.ddrEnceinte : undefined,
            }
          : type === 'etablissement'
            ? {
                ...common,
                telephone: form.telephone.trim(),
                region: form.region,
                regionCode: form.regionCode,
                departement: form.departement,
                departementCode: form.departementCode,
                arrondissement: form.arrondissement,
                arrondissementCode: form.arrondissementCode,
                latitude: form.latitude,
                longitude: form.longitude,
                etablissementNom: establishmentChoice?.mode === 'existing'
                  ? establishmentChoice.centre.nom
                  : establishmentChoice?.establishment.nom.trim(),
                etablissementId: establishmentChoice?.mode === 'existing'
                  ? establishmentChoice.centre.id
                  : undefined,
                etablissementManuel: establishmentChoice?.mode === 'manual'
                  ? {
                      ...establishmentChoice.establishment,
                      nom: establishmentChoice.establishment.nom.trim(),
                      adresse: establishmentChoice.establishment.adresse.trim(),
                      ville: establishmentChoice.establishment.ville.trim(),
                      region: form.region,
                      regionCode: form.regionCode,
                      departement: form.departement,
                      departementCode: form.departementCode,
                      arrondissement: form.arrondissement,
                      arrondissementCode: form.arrondissementCode,
                      latitude: form.latitude ?? establishmentChoice.establishment.latitude,
                      longitude: form.longitude ?? establishmentChoice.establishment.longitude,
                      logoDataUrl: logoPreview ?? undefined,
                    }
                  : undefined,
                fonction: form.fonction.trim(),
              }
            : (() => {
              const data = new FormData()
              Object.entries({
                ...common,
                telephone: form.telephone.trim(),
                specialite: form.specialite.trim(),
                numeroOrdre: form.numeroOrdre.trim(),
                region: form.region,
                regionCode: form.regionCode,
                departement: form.departement,
                departementCode: form.departementCode,
                arrondissement: form.arrondissement,
                arrondissementCode: form.arrondissementCode,
                latitude: form.latitude ?? '',
                longitude: form.longitude ?? '',
                typePieceIdentite,
              }).forEach(([key, value]) => data.append(key, String(value)))
              data.append('pieceIdentite', pieceIdentite as File)
              if (typePieceIdentite === 'CNI') {
                data.append('pieceIdentiteVerso', pieceIdentiteVerso as File)
              }
              data.append('photoVerification', photoVerification as File)
              if (medecinEtablissement?.mode === 'existing') {
                data.append('etablissementId', String(medecinEtablissement.centre.id))
              }
              return data
            })()

      await register(payload, { timeout: 30000 })
      setBackendStatus('up')
      toast.success(
        type === 'medecin'
          ? medecinEtablissement?.mode === 'existing'
            ? t('visitor.register.toastDoctorCreatedWithAffiliation', { nom: medecinEtablissement.centre.nom })
            : t('visitor.register.toastDoctorCreated')
          : type === 'etablissement'
            ? t('visitor.register.toastEstablishmentCreated')
            : t('visitor.register.toastPatientCreated'),
      )
      router.push('/login?registered=1')
    } catch (error: any) {
      const status = error.response?.status as number | undefined
      const serverMessage = apiErrorMessage(error, '')

      if (!error.response || error.code === 'ECONNABORTED') {
        // Aucune réponse HTTP (backend injoignable, CORS, timeout) : ce n'est
        // pas une erreur de saisie, le backend est hors de portée.
        setBackendStatus('down')
        toast.error(t('visitor.register.toastNetworkDown'))
      } else if (status === 409) {
        toast.error(serverMessage || t('visitor.register.toastEmailTaken'))
      } else if (status === 422) {
        toast.error(serverMessage || t('visitor.register.toastInvalidInfo'))
      } else if (status === 429) {
        toast.error(serverMessage || t('visitor.register.toastTooMany'))
      } else if (status !== undefined && status >= 500) {
        setBackendStatus('down')
        toast.error(typeof serverMessage === 'string' && serverMessage ? serverMessage : t('visitor.register.toastServiceDown'))
      } else {
        toast.error(serverMessage || t('visitor.register.toastServiceDown'))
      }
    } finally {
      setLoading(false)
    }
  }

  const handleGoogle = async (credentialResponse: { credential?: string }) => {
    if (!credentialResponse.credential) {
      toast.error(t('visitor.login.googleNoToken'))
      return
    }

    setLoading(true)
    try {
      const result = await loginWithGoogle(credentialResponse.credential)
      if (result?.status === 'mfa') {
        toast.success(t('visitor.login.successWelcome'))
        router.push('/login')
        return
      }
      toast.success(t('visitor.login.googleSuccess'))
      router.push(destinationForUser(result?.user ?? {}))
    } catch (error: any) {
      const message = apiErrorMessage(error, '')
      toast.error(message || t('visitor.register.googleSignupFailed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title={t('visitor.register.title')}
      description={t('visitor.register.description')}
      variant="register"
    >
      <div className="mb-7 flex items-start">
        {steps.map((label, index) => {
          const completed = index < step
          const active = index === step

          return (
            <div key={label} className="flex min-w-0 flex-1 items-start last:flex-none">
              <div className="flex min-w-[60px] flex-col items-center">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                    completed || active
                      ? 'border-primary-500 bg-primary-500 text-white'
                      : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900'
                  }`}
                >
                  {completed ? <Check className="h-4 w-4" /> : index + 1}
                </div>
                <span
                  className={`mt-1.5 text-[11px] font-semibold sm:text-xs ${
                    active ? 'text-primary-600 dark:text-mint-400' : 'text-slate-500'
                  }`}
                >
                  {t(label)}
                </span>
              </div>
              {index < steps.length - 1 && (
                <div className={`mt-4 h-px min-w-4 flex-1 ${completed ? 'bg-primary-500' : 'bg-slate-200 dark:bg-slate-800'}`} />
              )}
            </div>
          )
        })}
      </div>

      {backendStatus === 'down' && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-500/25 dark:bg-red-500/10"
        >
          <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-300" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-red-900 dark:text-red-100">{t('visitor.register.backendDownTitle')}</p>
            <p className="mt-1 text-justify text-xs leading-5 text-red-700 dark:text-red-300 lg:text-left">{t('visitor.register.backendDownDesc')}</p>
          </div>
          <button
            type="button"
            onClick={() => void checkBackend()}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white transition hover:bg-red-700"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('visitor.register.backendDownRetry')}
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {step === 0 && (
          <motion.div
            key="profile"
            initial={reducedMotion ? false : { opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, x: -18 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
            className="space-y-5"
          >
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <button
                type="button"
                onClick={() => chooseType('patient')}
                className="group min-h-[152px] rounded-lg border border-slate-200 bg-slate-50 p-5 text-left transition hover:border-primary-500 hover:bg-mint-50 focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-mint-400 dark:hover:bg-primary-900/30"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-mint-100 text-primary-600 group-hover:bg-primary-500 group-hover:text-white dark:bg-primary-900 dark:text-mint-300">
                  <User className="h-5 w-5" />
                </div>
                <span className="block font-display text-base font-semibold text-slate-950 dark:text-white">{t('visitor.register.patientCardTitle')}</span>
                <span className="mt-1 block text-xs leading-5 text-slate-600 dark:text-slate-400">
                  {t('visitor.register.patientCardDesc')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => chooseType('medecin')}
                className="group min-h-[152px] rounded-lg border border-slate-200 bg-slate-50 p-5 text-left transition hover:border-primary-500 hover:bg-mint-50 focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-mint-400 dark:hover:bg-primary-900/30"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-100 text-cyan-700 group-hover:bg-cyan-600 group-hover:text-white dark:bg-cyan-950 dark:text-cyan-300">
                  <Stethoscope className="h-5 w-5" />
                </div>
                <span className="block font-display text-base font-semibold text-slate-950 dark:text-white">{t('visitor.register.doctorCardTitle')}</span>
                <span className="mt-1 block text-xs leading-5 text-slate-600 dark:text-slate-400">
                  {t('visitor.register.doctorCardDesc')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => chooseType('etablissement')}
                className="group min-h-[152px] rounded-lg border border-slate-200 bg-slate-50 p-5 text-left transition hover:border-primary-500 hover:bg-mint-50 focus:outline-none focus:ring-4 focus:ring-primary-500/15 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-mint-400 dark:hover:bg-primary-900/30"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white dark:bg-emerald-950 dark:text-emerald-300">
                  <Hospital className="h-5 w-5" />
                </div>
                <span className="block font-display text-base font-semibold text-slate-950 dark:text-white">{t('visitor.register.establishmentCardTitle')}</span>
                <span className="mt-1 block text-xs leading-5 text-slate-600 dark:text-slate-400">
                  {t('visitor.register.establishmentCardDesc')}
                </span>
              </button>
            </div>

            {GOOGLE_ENABLED && (
              <>
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('visitor.register.or')}</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>

                <div className={`flex flex-col items-center gap-2 ${loading ? 'pointer-events-none opacity-60' : ''}`}>
                  <GoogleLogin
                    onSuccess={handleGoogle}
                    onError={() => toast.error(t('visitor.register.googleSignupFailed'))}
                    text="signup_with"
                    shape="rectangular"
                    width={280}
                  />
                  <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                    {t('visitor.register.googlePatientNote')}
                  </p>
                </div>
              </>
            )}
          </motion.div>
        )}

        {step === 1 && (
          <motion.div
            key="identity"
            initial={reducedMotion ? false : { opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, x: -18 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
            className="space-y-4"
          >
            <p className="text-justify text-xs text-slate-600 dark:text-slate-400 lg:text-left">
              {t('visitor.register.requiredFieldsNote')} <span className="font-semibold text-red-500">*</span> {t('visitor.register.requiredFieldsNoteEnd')}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('visitor.register.firstNameLabel')} error={errors.prenom} hint={t('visitor.register.firstNameHint')} required>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    value={form.prenom}
                    onChange={setField('prenom')}
                    onBlur={() => validateField('prenom')}
                    autoComplete="given-name"
                    aria-invalid={Boolean(errors.prenom)}
                    className={`${inputClass} pl-10`}
                    placeholder={t('visitor.register.firstNamePlaceholder')}
                  />
                </div>
              </Field>
              <Field label={t('visitor.register.lastNameLabel')} error={errors.nom} hint={t('visitor.register.lastNameHint')} required>
                <input
                  value={form.nom}
                  onChange={setField('nom')}
                  onBlur={() => validateField('nom')}
                  autoComplete="family-name"
                  aria-invalid={Boolean(errors.nom)}
                  className={inputClass}
                  placeholder={t('visitor.register.lastNamePlaceholder')}
                />
              </Field>
            </div>

            <Field
              label={t('visitor.register.emailLabel')}
              error={errors.email}
              hint={t('visitor.register.emailHint')}
              required
            >
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="email"
                  value={form.email}
                  onChange={setField('email')}
                  onBlur={() => validateField('email')}
                  autoComplete="email"
                  inputMode="email"
                  aria-invalid={Boolean(errors.email)}
                  className={`${inputClass} pl-10`}
                  placeholder={t('visitor.register.emailPlaceholder')}
                />
              </div>
            </Field>

            <Field label={t('visitor.register.passwordLabel')} error={errors.password} required>
              <>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={setField('password')}
                    onBlur={() => validateField('password')}
                    autoComplete="new-password"
                    aria-invalid={Boolean(errors.password)}
                    className={`${inputClass} pl-10 pr-12`}
                    placeholder={t('visitor.register.passwordPlaceholder')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
                    aria-label={showPassword ? t('visitor.register.hidePasswordAria') : t('visitor.register.showPasswordAria')}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <div className="mt-2 grid gap-x-3 gap-y-1 sm:grid-cols-2" aria-label={t('visitor.register.pwCriteriaAria')}>
                  {passwordChecks.map((check) => (
                    <div
                      key={check.label}
                      className={`flex items-center gap-1.5 text-[11px] ${
                        check.valid ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {check.valid ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Circle className="h-3 w-3 shrink-0" />}
                      <span>{check.label}</span>
                    </div>
                  ))}
                </div>
              </>
            </Field>

            <Field
              label={t('visitor.register.confirmPasswordLabel')}
              error={errors.confirmPassword}
              hint={t('visitor.register.confirmPasswordHint')}
              required
            >
              <input
                type={showPassword ? 'text' : 'password'}
                value={form.confirmPassword}
                onChange={setField('confirmPassword')}
                onBlur={() => validateField('confirmPassword')}
                autoComplete="new-password"
                aria-invalid={Boolean(errors.confirmPassword)}
                className={inputClass}
                placeholder={t('visitor.register.confirmPasswordPlaceholder')}
              />
            </Field>

            <label className="flex cursor-pointer items-start gap-3 text-xs leading-5 text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(event) => {
                  setAcceptedTerms(event.target.checked)
                  if (errors.terms) setErrors((current) => ({ ...current, terms: undefined }))
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-primary-500"
              />
              <span>
                {t('visitor.register.termsLabel')}
              </span>
            </label>
            {errors.terms && <p className="text-xs font-medium text-red-700 dark:text-red-300">{errors.terms}</p>}
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="details"
            initial={reducedMotion ? false : { opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, x: -18 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
            className="space-y-4"
          >
            {type === 'patient' ? (
              <>
                <div className="text-justify flex items-start gap-3 rounded-lg border border-mint-100 bg-mint-50 px-4 py-3 text-xs leading-5 text-primary-800 dark:border-primary-800/50 dark:bg-primary-900/30 dark:text-mint-200 lg:text-left">
                  <HeartPulse className="mt-0.5 h-4 w-4 shrink-0" />
                  {t('visitor.register.patientInfoNote')}
                </div>
                <Field
                  label={t('visitor.register.phoneOptionalLabel')}
                  error={errors.telephone}
                  hint={t('visitor.register.phoneHint')}
                >
                  <PhoneField
                    value={form.telephone}
                    onChange={(telephone) => {
                      setForm((current) => ({ ...current, telephone }))
                      if (errors.telephone) setErrors((current) => ({ ...current, telephone: undefined }))
                    }}
                    country={phoneCountry}
                    onCountryChange={setPhoneCountry}
                    inputClass={inputClass}
                    onBlur={() => validateField('telephone')}
                  />
                </Field>
                <CameroonGeographyFields value={geography} onChange={setGeography} inputClass={inputClass} error={errors.geography} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t('visitor.register.quartierLabel')} hint={t('visitor.register.quartierHint')}>
                    <QuartierAutocomplete
                      value={form.quartier}
                      onChange={(quartier) => {
                        setForm((current) => ({ ...current, quartier }))
                        if (errors.quartier) setErrors((current) => ({ ...current, quartier: undefined }))
                      }}
                      onGeoSelect={(geo) => {
                        setForm((current) => ({ ...current, latitude: geo.latitude, longitude: geo.longitude }))
                      }}
                      inputClass={inputClass}
                      placeholder={t('visitor.register.quartierPlaceholder')}
                    />
                  </Field>
                  <Field label={t('visitor.register.bloodGroupLabel')} error={errors.groupeSanguin} hint={t('visitor.register.bloodGroupHint')}>
                    <CatalogueSelect
                      value={form.groupeSanguin}
                      onChange={(value) => setForm((current) => ({ ...current, groupeSanguin: value }))}
                      options={bloodGroups}
                      placeholder={t('visitor.register.bloodGroupPlaceholder')}
                    />
                  </Field>
                </div>
                <Field
                  label={t('visitor.register.allergiesLabel')}
                  hint={t('visitor.register.allergiesHint')}
                >
                  <input
                    value={form.allergies}
                    onChange={setField('allergies')}
                    className={inputClass}
                    placeholder={t('visitor.register.allergiesPlaceholder')}
                  />
                </Field>
                <Field
                  label={t('visitor.register.emergencyContactLabel')}
                  hint={t('visitor.register.emergencyContactHint')}
                >
                  <input
                    value={form.contactsUrgence}
                    onChange={setField('contactsUrgence')}
                    className={inputClass}
                    placeholder={t('visitor.register.emergencyContactPlaceholder')}
                  />
                </Field>
                {/* Déclaration de grossesse : ouvre l'accès au suivi « Ma grossesse » */}
                <div className="rounded-xl border border-[#E3DED2] bg-[#FBFAF6] p-4 dark:border-white/10 dark:bg-white/5">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-[#0E7A5F]"
                      checked={form.enceinteActuellement}
                      onChange={(event) => setForm((current) => ({
                        ...current,
                        enceinteActuellement: event.target.checked,
                        ddrEnceinte: event.target.checked ? current.ddrEnceinte : '',
                      }))}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {t('visitor.register.enceinteLabel')}
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-slate-600 dark:text-slate-400">
                        {t('visitor.register.enceinteHint')}
                      </span>
                    </span>
                  </label>
                  {form.enceinteActuellement ? (
                    <div className="mt-3">
                      <Field label={t('visitor.register.ddrLabel')} hint={t('visitor.register.ddrHint')}>
                        <input
                          type="date"
                          value={form.ddrEnceinte}
                          max={new Date().toLocaleDateString('en-CA')}
                          onChange={(event) => setForm((current) => ({ ...current, ddrEnceinte: event.target.value }))}
                          className={inputClass}
                        />
                      </Field>
                    </div>
                  ) : null}
                </div>
              </>
            ) : type === 'etablissement' ? (
              <>
                <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
                  {t('visitor.register.establishmentManagerNote')}
                </div>
                <Field
                  label={t('visitor.register.establishmentNameLabel')}
                  error={errors.etablissementNom}
                  hint={t('visitor.register.establishmentNameHint')}
                  required
                >
                  <EstablishmentSelector
                    value={establishmentChoice}
                    error={errors.etablissementNom}
                    inputClass={inputClass}
                    onChange={(choice) => {
                      setEstablishmentChoice(choice)
                      setForm((current) => ({
                        ...current,
                        etablissementNom: choice?.mode === 'existing'
                          ? choice.centre.nom
                          : choice?.establishment.nom ?? '',
                        ...(choice?.mode === 'existing'
                          ? {
                              region: choice.centre.region ?? current.region,
                              regionCode: choice.centre.regionCode ?? current.regionCode,
                              departement: choice.centre.departement ?? current.departement,
                              departementCode: choice.centre.departementCode ?? current.departementCode,
                              arrondissement: choice.centre.arrondissement ?? current.arrondissement,
                              arrondissementCode: choice.centre.arrondissementCode ?? current.arrondissementCode,
                              latitude: choice.centre.latitude ?? current.latitude,
                              longitude: choice.centre.longitude ?? current.longitude,
                            }
                          : choice?.establishment
                            ? {
                                region: choice.establishment.region || current.region,
                                regionCode: choice.establishment.regionCode || current.regionCode,
                                departement: choice.establishment.departement || current.departement,
                                departementCode: choice.establishment.departementCode || current.departementCode,
                                arrondissement: choice.establishment.arrondissement || current.arrondissement,
                                arrondissementCode: choice.establishment.arrondissementCode || current.arrondissementCode,
                                latitude: choice.establishment.latitude ?? current.latitude,
                                longitude: choice.establishment.longitude ?? current.longitude,
                              }
                            : {}),
                      }))
                      if (errors.etablissementNom) {
                        setErrors((current) => ({ ...current, etablissementNom: undefined }))
                      }
                    }}
                  />
                </Field>
                {establishmentChoice?.mode === 'manual' && (
                  <div className="rounded-xl border border-slate-200 bg-white/70 p-4 dark:border-slate-700 dark:bg-slate-900/50">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <EstablishmentLogo
                        src={logoPreview}
                        name={form.etablissementNom || t('visitor.register.logoFallbackName')}
                        size="lg"
                        detour={false}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {t('visitor.register.logoLabel')}
                        </p>
                        <p className="mt-0.5 text-xs leading-5 text-slate-600 dark:text-slate-400">
                          {t('visitor.register.logoHint')}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <label
                            className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 ${
                              logoProcessing ? 'pointer-events-none opacity-60' : ''
                            }`}
                          >
                            {logoProcessing ? (
                              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <UploadCloud className="h-4 w-4" aria-hidden="true" />
                            )}
                            {logoProcessing
                              ? t('visitor.register.logoProcessing')
                              : logoPreview
                                ? t('visitor.register.logoReplace')
                                : t('visitor.register.logoChoose')}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="sr-only"
                              disabled={logoProcessing}
                              onChange={(event) => {
                                const file = event.target.files?.[0]
                                event.target.value = ''
                                void selectLogoFile(file)
                              }}
                            />
                          </label>
                          {logoPreview && !logoProcessing && (
                            <button
                              type="button"
                              onClick={() => setLogoPreview(null)}
                              className="inline-flex min-h-9 items-center rounded-lg px-2.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            >
                              {t('visitor.register.logoRemove')}
                            </button>
                          )}
                        </div>
                        {logoError && (
                          <p className="mt-2 text-[11px] font-medium text-red-700 dark:text-red-300">{logoError}</p>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                <CameroonGeographyFields
                  value={geography}
                  onChange={setGeography}
                  inputClass={inputClass}
                  error={errors.geography}
                />
                <Field
                  label={t('visitor.register.establishmentRoleLabel')}
                  hint={t('visitor.register.establishmentRoleHint')}
                >
                  <input
                    value={form.fonction}
                    onChange={setField('fonction')}
                    className={inputClass}
                    placeholder={t('visitor.register.establishmentRolePlaceholder')}
                  />
                </Field>
                <Field
                  label={t('visitor.register.phoneProLabel')}
                  error={errors.telephone}
                  hint={t('visitor.register.phoneProHint')}
                >
                  <PhoneField
                    value={form.telephone}
                    onChange={(telephone) => {
                      setForm((current) => ({ ...current, telephone }))
                      if (errors.telephone) setErrors((current) => ({ ...current, telephone: undefined }))
                    }}
                    country={phoneCountry}
                    onCountryChange={setPhoneCountry}
                    inputClass={inputClass}
                    onBlur={() => validateField('telephone')}
                  />
                </Field>
                <p className="flex items-start gap-2 text-justify rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] leading-5 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 lg:text-left">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {t('visitor.register.establishmentRegistrationNote')}
                </p>
              </>
            ) : (
              <>
                <div className="text-justify flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 lg:text-left">
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
                  {t('visitor.register.doctorPendingNote')}
                </div>
                <Field
                  label={t('visitor.register.specialityLabel')}
                  error={errors.specialite}
                  hint={t('visitor.register.specialityHint')}
                  required
                >
                  <div className="relative">
                    <Stethoscope className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <CatalogueSelect
                      value={form.specialite}
                      onChange={(value) => setForm((current) => ({ ...current, specialite: value }))}
                      options={specialities}
                      placeholder={t('visitor.register.specialityPlaceholder')}
                      className="pl-10"
                    />
                  </div>
                </Field>
                <Field
                  label={t('visitor.register.phoneProLabel')}
                  error={errors.telephone}
                  hint={t('visitor.register.phoneProHint')}
                >
                  <PhoneField
                    value={form.telephone}
                    onChange={(telephone) => {
                      setForm((current) => ({ ...current, telephone }))
                      if (errors.telephone) setErrors((current) => ({ ...current, telephone: undefined }))
                    }}
                    country={phoneCountry}
                    onCountryChange={setPhoneCountry}
                    inputClass={inputClass}
                    onBlur={() => validateField('telephone')}
                  />
                </Field>
                <Field
                  label={t('visitor.register.orderNumberLabel')}
                  error={errors.numeroOrdre}
                  hint={t('visitor.register.orderNumberHint')}
                  required
                >
                  <input
                    value={form.numeroOrdre}
                    onChange={setField('numeroOrdre')}
                    onBlur={() => validateField('numeroOrdre')}
                    aria-invalid={Boolean(errors.numeroOrdre)}
                    className={inputClass}
                    placeholder={t('visitor.register.orderNumberPlaceholder')}
                  />
                </Field>
                <Field
                  label={t('visitor.register.medecinEstablishmentLabel')}
                  hint={t('visitor.register.medecinEstablishmentHint')}
                >
                  <EstablishmentSelector
                    existingOnly
                    value={medecinEtablissement}
                    inputClass={inputClass}
                    onChange={setMedecinEtablissement}
                  />
                </Field>
                <CameroonGeographyFields value={geography} onChange={setGeography} inputClass={inputClass} error={errors.geography} />
                <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-700">
                  <div className="mb-4">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t('visitor.register.identityVerificationTitle')}
                    </h3>
                    <p className="mt-1 text-[11px] leading-4 text-slate-600 dark:text-slate-400">
                      {t('visitor.register.identityVerificationNote')}
                    </p>
                  </div>

                  <Field label={t('visitor.register.idTypeLabel')} error={errors.typePieceIdentite} required>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        ['CNI', t('visitor.register.cni')],
                        ['PASSPORT', t('visitor.register.passport')],
                      ] as const).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setTypePieceIdentite(value)}
                          className={`min-h-11 rounded-lg border px-3 text-sm font-semibold transition ${
                            typePieceIdentite === value
                              ? 'border-primary-500 bg-mint-50 text-primary-600 dark:bg-primary-900/40 dark:text-mint-300'
                              : 'border-slate-200 text-slate-600 hover:border-mint-400 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </Field>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <IdentityFileField
                      label={typePieceIdentite === 'CNI' ? t('visitor.register.cniFrontLabel') : t('visitor.register.passportPageLabel')}
                      description={t('visitor.register.cniFrontDesc')}
                      accept="image/jpeg,image/png,image/webp"
                      file={pieceIdentite}
                      error={errors.pieceIdentite}
                      icon={FileText}
                      onChange={(file) => selectIdentityFile('pieceIdentite', file)}
                    />
                    {typePieceIdentite === 'CNI' && (
                      <IdentityFileField
                        label={t('visitor.register.cniBackLabel')}
                        description={t('visitor.register.cniBackDesc')}
                        accept="image/jpeg,image/png,image/webp"
                        file={pieceIdentiteVerso}
                        error={errors.pieceIdentiteVerso}
                        icon={FileText}
                        onChange={(file) => selectIdentityFile('pieceIdentiteVerso', file)}
                      />
                    )}
                    <IdentityFileField
                      label={t('visitor.register.facePhotoLabel')}
                      description={t('visitor.register.facePhotoDesc')}
                      accept="image/jpeg,image/png,image/webp"
                      file={photoVerification}
                      error={errors.photoVerification}
                      icon={Camera}
                      onChange={(file) => selectIdentityFile('photoVerification', file)}
                    />
                  </div>
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {step > 0 && (
        <div className="mt-7 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={back}
            disabled={loading}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            {t('visitor.register.back')}
          </button>
          {step < 2 ? (
            <button
              type="button"
              onClick={next}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-500 px-5 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/20"
            >
              {t('visitor.register.continue')}
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-500 px-5 text-sm font-semibold text-white transition hover:bg-primary-600 focus:outline-none focus:ring-4 focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {loading ? t('visitor.register.creating') : t('visitor.register.createAccountButton')}
            </button>
          )}
        </div>
      )}

      <p className="mt-7 text-center text-sm text-slate-600 dark:text-slate-400">
        {t('visitor.register.alreadyRegistered')}{' '}
        <Link href="/login" className="font-semibold text-primary-500 hover:text-primary-700 dark:text-mint-400">
          {t('visitor.register.login')}
        </Link>
      </p>
    </AuthLayout>
  )
}

function IdentityFileField({
  label,
  description,
  accept,
  file,
  error,
  icon: Icon,
  onChange,
}: {
  label: string
  description: string
  accept: string
  file: File | null
  error?: string
  icon: React.ComponentType<{ className?: string }>
  onChange: (file?: File) => void
}) {
  const { t } = useTranslation()
  return (
    <div>
      <span className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200">
        {label}<span className="ml-1 text-red-500">*</span>
      </span>
      <label className={`flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-4 text-center transition ${
        error
          ? 'border-red-400 bg-red-50/60 dark:bg-red-950/20'
          : file
            ? 'border-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/20'
            : 'border-slate-300 bg-slate-50 hover:border-primary-500 hover:bg-mint-50/60 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-mint-400'
      }`}>
        <input
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(event) => onChange(event.target.files?.[0])}
        />
        <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-white text-primary-500 dark:bg-slate-800 dark:text-mint-400">
          {file ? <Check className="h-5 w-5 text-emerald-600" /> : <Icon className="h-5 w-5" />}
        </div>
        <span className="max-w-full break-all text-xs font-semibold text-slate-800 dark:text-slate-100">
          {file?.name || t('visitor.register.chooseFile')}
        </span>
        <span className="mt-1 text-[11px] leading-4 text-slate-600 dark:text-slate-400">
          {file ? `${(file.size / 1024 / 1024).toFixed(2)} ${t('visitor.register.megabytes')}` : description}
        </span>
        {!file && <UploadCloud className="mt-2 h-4 w-4 text-slate-500" />}
      </label>
      {error && (
        <p className="mt-1.5 flex gap-1.5 text-xs font-medium text-red-700 dark:text-red-300">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  )
}

function Field({
  label,
  error,
  hint,
  required = false,
  children,
}: {
  label: string
  error?: string
  hint?: string
  required?: boolean
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-slate-700 dark:text-slate-200">
        {label}
        {required && (
          <>
            <span className="ml-1 text-red-500" aria-hidden="true">*</span>
            <span className="sr-only"> {t('visitor.register.required')}</span>
          </>
        )}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-red-700 dark:text-red-300" role="alert">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : (
        hint && <p className="mt-1.5 text-[11px] leading-4 text-slate-600 dark:text-slate-400">{hint}</p>
      )}
    </div>
  )
}
