'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import {
  AtSign, BadgeCheck, BriefcaseBusiness, Camera, Check, Droplet, Edit3,
  FileText, Globe, HeartPulse, ImagePlus, Loader2, Lock, MapPin, Save,
  Trash2, UserRound, UsersRound, X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../ui/Toast'
import CameroonGeographyFields from '../auth/CameroonGeographyFields'
import QuartierAutocomplete from '../auth/QuartierAutocomplete'
import PhoneField from '../forms/PhoneField'
import UrlField from '../forms/UrlField'
import TagEditor from '../forms/TagEditor'
import EmergencyContactsEditor from '../forms/EmergencyContactsEditor'
import SecurityShield from '../security/SecurityShield'
import MediaCropModal from '../forms/MediaCropModal'
import VerifiedMark from '../ui/VerifiedMark'
import { useMedicalCatalogue } from '../../hooks/useMedicalCatalogue'
import { checkPhone, countryFromPhone, e164Phone, type CountryCode } from '../../lib/phone'
import { resolveImgPath } from '../../lib/config'
import { apiErrorMessage } from '../../lib/apiError'
import { TYPES_PERSONNEL } from '../../lib/personnelRoles'

type Role = 'patient' | 'personnel' | 'manager' | 'admin'

const CONFIG: Record<Role, { title: string; intro: string; badge: string; icon: any }> = {
  patient: { title: 'visitor.profil.titlePatient', intro: 'visitor.profil.intro', badge: 'visitor.profil.patient', icon: HeartPulse },
  personnel: { title: 'visitor.profil.titlePersonnel', intro: 'visitor.profil.introStaff', badge: 'visitor.profil.personnelLabel', icon: UsersRound },
  manager: { title: 'visitor.profil.titleManager', intro: 'visitor.profil.introManager', badge: 'visitor.profil.facilityLabel', icon: BriefcaseBusiness },
  admin: { title: 'visitor.profil.titleAdmin', intro: 'visitor.profil.introAdmin', badge: 'visitor.profil.titleAdmin', icon: SecurityShield },
}

const SOCIAL_FIELDS = [
  ['siteWeb', 'website'], ['linkedinUrl', 'linkedin'], ['facebookUrl', 'facebook'],
  ['instagramUrl', 'instagram'], ['xUrl', 'x'], ['tiktokUrl', 'tiktok'], ['youtubeUrl', 'youtube'],
] as const

const DOCUMENT_TYPES = ['CNI', 'PASSEPORT', 'DIPLOME', 'CARTE_PROFESSIONNELLE', 'AUTRE']

const inputClass = 'h-11 w-full rounded-md border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white'
const labelClass = 'mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-slate-300'

function formFromUser(user: any) {
  return {
    prenom: user?.prenom ?? '',
    nom: user?.nom ?? '',
    telephone: user?.telephone ?? '',
    dateNaissance: user?.dateNaissance ? String(user.dateNaissance).slice(0, 10) : '',
    sexe: user?.sexe ?? '',
    quartier: user?.quartier ?? '',
    siteWeb: user?.siteWeb ?? '',
    linkedinUrl: user?.linkedinUrl ?? '',
    facebookUrl: user?.facebookUrl ?? '',
    instagramUrl: user?.instagramUrl ?? '',
    xUrl: user?.xUrl ?? '',
    tiktokUrl: user?.tiktokUrl ?? '',
    youtubeUrl: user?.youtubeUrl ?? '',
    region: user?.region ?? '',
    regionCode: user?.regionCode ?? '',
    departement: user?.departement ?? '',
    departementCode: user?.departementCode ?? '',
    arrondissement: user?.arrondissement ?? '',
    arrondissementCode: user?.arrondissementCode ?? '',
    latitude: user?.latitude ?? null,
    longitude: user?.longitude ?? null,
    groupeSanguin: user?.groupeSanguin ?? '',
    allergies: Array.isArray(user?.allergies) ? [...user.allergies] : [],
    contactsUrgence: Array.isArray(user?.contactsUrgence)
      ? user.contactsUrgence.map((c: any) => ({ nom: c?.nom ?? '', telephone: c?.telephone ?? '', lien: c?.lien ?? '' }))
      : [],
    grossesseDeclaree: Boolean(user?.grossesseDeclaree),
    grossesseDeclareeDdr: user?.grossesseDeclareeDdr ?? '',
    typePersonnel: user?.typePersonnel ?? 'RECEPTIONNISTE',
    fonction: user?.fonction ?? '',
    numeroOrdre: user?.numeroOrdre ?? '',
    etablissementNom: user?.etablissementNom ?? '',
    estEnLigne: Boolean(user?.estEnLigne),
  }
}

function Card({ title, icon: Icon, children }: { title: string; icon: any; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-slate-200 bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-slate-900/50">
      <h2 className="mb-5 flex items-center gap-2 text-[15px] font-semibold text-[#0F2C52] dark:text-white">
        <Icon className="h-4 w-4 shrink-0 text-mint-600 dark:text-mint-300" />{title}
      </h2>
      {children}
    </section>
  )
}

export default function RoleProfilePage({ role }: { role: Role }) {
  const { t, i18n } = useTranslation()
  const { user, updateUser } = useAuth()
  const toast = useToast()
  const { bloodGroups } = useMedicalCatalogue()
  const avatarRef = useRef<HTMLInputElement | null>(null)
  const coverRef = useRef<HTMLInputElement | null>(null)
  const synced = useRef(false)
  const config = CONFIG[role]

  const [form, setForm] = useState<any>(() => formFromUser(user))
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>(() => countryFromPhone(user?.telephone))
  const [uploading, setUploading] = useState<'avatar' | 'cover' | 'document' | null>(null)
  const [cropTarget, setCropTarget] = useState<{ kind: 'avatar' | 'cover'; file: File } | null>(null)
  const [documentType, setDocumentType] = useState(DOCUMENT_TYPES[0])

  const { data: fresh } = useSWR<any>(user?.id ? `/api/users/${user.id}` : null)
  const { data: personnelInfo, mutate: mutateDocuments } = useSWR<any>(
    role === 'personnel' ? '/api/personnel/moi' : null
  )

  useEffect(() => {
    if (!fresh || synced.current) return
    synced.current = true
    setForm(formFromUser(fresh))
    setPhoneCountry(countryFromPhone(fresh.telephone))
    updateUser(fresh)
  }, [fresh, updateUser])

  const profile = { ...(user ?? {}), ...(fresh ?? {}) }
  const set = (key: string) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = event.target.type === 'checkbox' ? (event.target as HTMLInputElement).checked : event.target.value
    setForm((current: any) => ({ ...current, [key]: value }))
  }

  const completionSteps = useMemo(() => {
    const base = [
      { key: 'identity', done: Boolean(form.prenom && form.nom) },
      { key: 'phone', done: Boolean(form.telephone) },
      { key: 'neighborhood', done: Boolean(form.quartier) },
    ]
    if (role === 'patient') return [
      ...base,
      { key: 'emergency', done: (form.contactsUrgence ?? []).some((c: any) => c.nom || c.telephone) },
      { key: 'presence', done: Boolean(form.estEnLigne) },
      { key: 'photo', done: Boolean(profile.photoProfil) },
      { key: 'cover', done: Boolean(profile.photoCouverture) },
    ]
    if (role === 'personnel') return [
      ...base,
      { key: 'position', done: Boolean(form.fonction || form.typePersonnel) },
      { key: 'order', done: Boolean(form.numeroOrdre) },
      { key: 'documents', done: Array.isArray(personnelInfo?.documents) && personnelInfo.documents.length > 0 },
      { key: 'photo', done: Boolean(profile.photoProfil) },
    ]
    if (role === 'manager') return [
      ...base,
      { key: 'facility', done: Boolean(form.etablissementNom) },
      { key: 'presence', done: Boolean(form.estEnLigne) },
      { key: 'photo', done: Boolean(profile.photoProfil) },
      { key: 'cover', done: Boolean(profile.photoCouverture) },
    ]
    return [
      ...base,
      { key: 'security', done: true },
      { key: 'photo', done: Boolean(profile.photoProfil) },
    ]
  }, [form, profile, role, personnelInfo])

  const checks = useMemo(() => completionSteps.map((step) => step.done), [completionSteps])

  const handleSave = async () => {
    const phone = e164Phone(form.telephone, phoneCountry)
    if (form.telephone.trim() && !phone) {
      toast.error(t('visitor.fields.phoneInvalid', { country: phoneCountry }))
      return
    }
    setSaving(true)
    try {
      const payload: any = {
        prenom: form.prenom.trim() || null,
        nom: form.nom.trim() || null,
        telephone: phone,
        dateNaissance: form.dateNaissance || null,
        sexe: form.sexe || null,
        quartier: form.quartier.trim() || null,
        estEnLigne: form.estEnLigne,
        region: form.region || null,
        regionCode: form.regionCode || null,
        departement: form.departement || null,
        departementCode: form.departementCode || null,
        arrondissement: form.arrondissement || null,
        arrondissementCode: form.arrondissementCode || null,
        latitude: form.latitude ?? null,
        longitude: form.longitude ?? null,
      }
      for (const [key] of SOCIAL_FIELDS) payload[key] = String(form[key] ?? '').trim() || null
      if (role === 'patient') {
        payload.groupeSanguin = form.groupeSanguin || null
        payload.allergies = Array.isArray(form.allergies) ? form.allergies.filter(Boolean) : []
        payload.contactsUrgence = form.contactsUrgence
          .map((c: any) => ({ nom: String(c.nom ?? '').trim(), telephone: String(c.telephone ?? '').trim(), lien: String(c.lien ?? '').trim() }))
          .filter((c: any) => c.nom || c.telephone)
        payload.grossesseDeclaree = form.grossesseDeclaree
        payload.grossesseDeclareeDdr = form.grossesseDeclareeDdr || null
      } else if (role === 'personnel') {
        payload.typePersonnel = form.typePersonnel
        payload.fonction = form.fonction.trim() || null
        payload.numeroOrdre = form.numeroOrdre.trim() || null
      } else if (role === 'manager') {
        payload.etablissementNom = form.etablissementNom.trim() || null
        payload.fonction = form.fonction.trim() || null
      }
      const { data } = await api.patch(`/api/users/${profile.id}`, payload, {
        headers: { 'Content-Type': 'application/merge-patch+json' },
      })
      updateUser({ ...profile, ...data })
      setEditing(false)
      toast.success(t('visitor.profil.updateSuccess'))
    } catch (error) {
      toast.error(apiErrorMessage(error, t('visitor.profil.updateFailed')))
    } finally {
      setSaving(false)
    }
  }

  const requestImage = (kind: 'avatar' | 'cover', file: File | undefined) => {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error(t('visitor.profil.coverFormatError'))
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('visitor.profil.coverTooBig'))
      return
    }
    setCropTarget({ kind, file })
  }

  const uploadCroppedImage = async (cropped: File) => {
    const kind = cropTarget?.kind ?? 'avatar'
    setCropTarget(null)
    const file = cropped
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error(t('visitor.profil.coverFormatError'))
      return
    }
    setUploading(kind)
    const data = new FormData()
    data.append('file', file)
    try {
      const response = await api.post(kind === 'cover' ? '/api/profile/couverture' : '/api/profile/photo', data)
      updateUser({ ...profile, ...(kind === 'cover'
        ? { photoCouverture: response.data.photoCouverture }
        : { photoProfil: response.data.photoProfil }) })
      toast.success(t(kind === 'cover' ? 'visitor.profil.coverSuccess' : 'visitor.profil.photoSuccess'))
    } catch (error) {
      toast.error(apiErrorMessage(error, t(kind === 'cover' ? 'visitor.profil.coverFailed' : 'visitor.profil.photoFailed')))
    } finally {
      setUploading(null)
    }
  }

  const removeCover = async () => {
    setUploading('cover')
    try {
      await api.delete('/api/profile/couverture')
      updateUser({ ...profile, photoCouverture: null })
      toast.success(t('visitor.profil.coverSuccess'))
    } catch (error) {
      toast.error(apiErrorMessage(error, t('visitor.profil.coverFailed')))
    } finally {
      setUploading(null)
    }
  }

  const uploadDocument = async (file: File) => {
    if (file.size > 4 * 1024 * 1024) {
      toast.error(t('visitor.profil.coverTooBig'))
      return
    }
    setUploading('document')
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      await api.post('/api/personnel/documents', {
        typeDocument: documentType, titre: file.name, fichierData: base64,
      })
      await mutateDocuments()
      toast.success(t('visitor.profil.updateSuccess'))
    } catch (error) {
      toast.error(apiErrorMessage(error, t('visitor.profil.updateFailed')))
    } finally {
      setUploading(null)
    }
  }

  const initials = `${profile.prenom?.[0] ?? ''}${profile.nom?.[0] ?? ''}`.toUpperCase() || '—'
  const dateLocale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const publicHref = role === 'personnel' && profile.id ? `/personnel/${profile.id}` : null
  const securityHref = role === 'admin' ? '/admin/securite' : role === 'manager' ? '/espace-etablissement/securite' : role === 'personnel' ? '/personnel/securite' : '/patient/securite'
  const documents: any[] = Array.isArray(personnelInfo?.documents) ? personnelInfo.documents : []
  const personalTitle = role === 'patient'
    ? t('visitor.profil.titlePatientPersonal')
    : role === 'personnel'
      ? t('visitor.profil.titlePersonnelPersonal', { fonction: form.fonction || form.typePersonnel || t('visitor.profil.notProvided') })
      : role === 'manager'
        ? t('visitor.profil.titleManagerPersonal', { etablissement: form.etablissementNom || t('visitor.profil.notProvided') })
        : t('visitor.profil.titleAdminPersonal')

  return (
    <div className="min-h-[calc(100dvh-65px)] w-full bg-[#F7FAFC] px-1.5 py-5 sm:px-2.5 lg:px-3 dark:bg-[#0a1622]">
      <div className="mx-auto w-full max-w-none">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F2C52] dark:text-white sm:text-3xl">{personalTitle}</h1>
            <p className="mt-2 text-[15px] leading-7 text-slate-500 dark:text-slate-400">{t(config.intro)}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {editing && (
              <button type="button" onClick={() => { setEditing(false); setForm(formFromUser(profile)) }}
                className="inline-flex min-h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 transition hover:border-red-200 hover:text-red-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                <X className="h-4 w-4" />{t('visitor.profil.cancel')}
              </button>
            )}
            <button type="button" onClick={() => editing ? void handleSave() : setEditing(true)} disabled={saving}
              className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[#0F2C52] px-5 text-sm font-semibold text-white transition hover:bg-[#173A67] disabled:opacity-60">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? <Save className="h-4 w-4" /> : <Edit3 className="h-4 w-4" />}
              {editing ? t('visitor.profil.save') : t('visitor.profil.editProfile')}
            </button>
          </div>
        </div>

        <section className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/50">
          <div className="relative h-44 sm:h-52 lg:h-60">
            {profile.photoCouverture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={resolveImgPath(profile.photoCouverture)} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#0B1A33] via-[#173A67] to-[#0F8A6D]">
                <div className="absolute inset-0 opacity-[0.12]" style={{ backgroundImage: 'radial-gradient(circle, #fff 1px, transparent 1px)', backgroundSize: '24px 24px' }} />
              </div>
            )}
            {editing && (
              <div className="absolute right-4 top-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => coverRef.current?.click()} disabled={uploading === 'cover'}
                  className="inline-flex min-h-9 items-center gap-2 rounded-md border border-white/30 bg-black/35 px-3 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black/50 disabled:opacity-60">
                  {uploading === 'cover' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                  {t('visitor.profil.changeCover')}
                </button>
                {profile.photoCouverture && (
                  <button type="button" onClick={() => void removeCover()} disabled={uploading === 'cover'}
                    className="inline-flex min-h-9 items-center gap-2 rounded-md border border-white/30 bg-black/35 px-3 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-red-600/70 disabled:opacity-60">
                    <Trash2 className="h-3.5 w-3.5" />{t('visitor.profil.removeCover')}
                  </button>
                )}
              </div>
            )}
            <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
              onChange={(e) => { requestImage('cover', e.target.files?.[0]); e.target.value = '' }} />
          </div>
          <div className="relative z-10 px-3 pb-6 sm:px-5">
            <div className="-mt-14 flex flex-wrap items-end justify-between gap-4">
              <div className="relative shrink-0">
                <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-[#0F2C52] text-3xl font-semibold text-white shadow-sm sm:h-32 sm:w-32 dark:border-slate-900">
                  {profile.photoProfil ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={resolveImgPath(profile.photoProfil)} alt="" className="h-full w-full object-cover" />
                  ) : <span>{initials}</span>}
                </div>
                {editing && (
                  <button type="button" onClick={() => avatarRef.current?.click()} disabled={uploading === 'avatar'}
                    className="absolute -bottom-2 -right-2 flex h-9 w-9 items-center justify-center rounded-full bg-[#0F2C52] text-white ring-2 ring-white transition hover:bg-[#173A67] disabled:opacity-60 dark:ring-slate-900">
                    {uploading === 'avatar' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  </button>
                )}
                <input ref={avatarRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
                  onChange={(e) => { requestImage('avatar', e.target.files?.[0]); e.target.value = '' }} />
                <MediaCropModal
                  file={cropTarget?.file ?? null}
                  variant={cropTarget?.kind ?? 'avatar'}
                  onCancel={() => setCropTarget(null)}
                  onApply={(file) => void uploadCroppedImage(file)}
                />
              </div>
              <div className="min-w-0 flex-1 pb-1">
                {role !== 'personnel' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-mint-200 bg-mint-50 px-2.5 py-1 text-[11px] font-semibold text-mint-700 dark:border-mint-400/30 dark:bg-mint-400/10 dark:text-mint-300">
                      <BadgeCheck className="h-3.5 w-3.5" />{t(config.badge)}
                    </span>
                  </div>
                ) : null}
                <h2 className="mt-3 break-words font-display text-2xl font-semibold tracking-tight text-[#0F2C52] dark:text-white sm:text-3xl">
                  {profile.prenom} {profile.nom}
                  {role === 'personnel' && profile.estValide ? (
                    <VerifiedMark className="ml-2 inline-block h-5 w-5 align-middle" label={t('visitor.profil.personnelValidation.VALIDE', { defaultValue: t('visitor.profil.verifiedAccount') })} />
                  ) : null}
                </h2>
                <p className="mt-1 break-all text-sm text-slate-500 dark:text-slate-400">{profile.email}</p>
              </div>
              <div className="shrink-0 pb-1 text-right">
                <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.completion')}</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#0F8A6D]">
                  {Math.round((checks.filter(Boolean).length / checks.length) * 100)}%
                </p>
              </div>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border border-slate-100 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.email')}</p>
                <p className="mt-1 break-all text-sm font-semibold text-slate-800 dark:text-white">{profile.email || '—'}</p>
              </div>
              <div className="rounded-md border border-slate-100 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.mainContact')}</p>
                <p className="mt-1 break-words text-sm font-semibold text-slate-800 dark:text-white">{form.telephone || '—'}</p>
              </div>
              <div className="rounded-md border border-slate-100 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                <p className="text-[11px] font-semibold text-slate-400">
                  {role === 'manager' ? t('visitor.profil.facilityLabel') : role === 'personnel' ? t('visitor.profil.positionTitle') : t('visitor.profil.neighborhood')}
                </p>
                <p className="mt-1 break-words text-sm font-semibold text-slate-800 dark:text-white">
                  {role === 'manager' ? (form.etablissementNom || '—') : role === 'personnel' ? (form.fonction || form.typePersonnel) : (form.quartier || '—')}
                </p>
              </div>
              <div className="rounded-md border border-slate-100 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.presenceLabel')}</p>
                <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-white">
                  {form.estEnLigne ? t('visitor.profil.available', { defaultValue: 'En ligne' }) : t('visitor.profil.notProvided')}
                </p>
              </div>
            </div>
          </div>
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-5">
            <Card title={t('visitor.profil.identity')} icon={UserRound}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label><span className={labelClass}>{t('visitor.profil.firstName', { defaultValue: 'Prénom' })}</span>
                  {editing ? <input className={inputClass} value={form.prenom} onChange={set('prenom')} /> : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.prenom || '—'}</p>}</label>
                <label><span className={labelClass}>{t('visitor.profil.lastName', { defaultValue: 'Nom' })}</span>
                  {editing ? <input className={inputClass} value={form.nom} onChange={set('nom')} /> : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.nom || '—'}</p>}</label>
                <label className="sm:col-span-2"><span className={labelClass}>{t('visitor.profil.phoneLabel', { defaultValue: 'Téléphone' })}</span>
                  {editing
                    ? <PhoneField value={form.telephone} onChange={(value) => setForm((c: any) => ({ ...c, telephone: value }))} country={phoneCountry} onCountryChange={setPhoneCountry} />
                    : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.telephone || '—'}</p>}</label>
                <label><span className={labelClass}>{t('visitor.profil.birthDate')}</span>
                  {editing ? <input type="date" className={inputClass} value={form.dateNaissance ?? ''} onChange={set('dateNaissance')} /> : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.dateNaissance ? new Date(form.dateNaissance).toLocaleDateString('fr-FR') : '—'}</p>}</label>
                <label><span className={labelClass}>{t('visitor.profil.gender')}</span>
                  {editing ? (
                    <select className={inputClass} value={form.sexe ?? ''} onChange={set('sexe')}>
                      <option value="">{t('visitor.profil.genderUnspecified')}</option>
                      <option value="M">{t('visitor.profil.genderMale')}</option>
                      <option value="F">{t('visitor.profil.genderFemale')}</option>
                    </select>
                  ) : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.sexe === 'F' ? t('visitor.profil.genderFemale') : form.sexe === 'M' ? t('visitor.profil.genderMale') : '—'}</p>}</label>
                <p className="text-xs text-slate-500 sm:col-span-2 dark:text-slate-400">{t('visitor.profil.birthdayHint')}</p>
                <label className="sm:col-span-2"><span className={labelClass}>{t('visitor.profil.neighborhood')}</span>
                  {editing
                    ? <QuartierAutocomplete value={form.quartier} onChange={(value) => setForm((c: any) => ({ ...c, quartier: value }))} inputClass={inputClass} />
                    : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.quartier || '—'}</p>}</label>
                {editing && (
                  <label className="sm:col-span-2 flex items-center gap-2.5">
                    <input type="checkbox" checked={form.estEnLigne} onChange={set('estEnLigne')} className="h-4 w-4 rounded-sm accent-[#0F8A6D]" />
                    <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('visitor.profil.presenceLabel')}</span>
                  </label>
                )}
              </div>
              {!editing && (
                <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3 dark:border-white/10">
                  <div><span className={labelClass}>{t('visitor.profil.region')}</span>
                    <p className="text-sm font-medium text-slate-800 dark:text-white">{form.region || '—'}</p></div>
                  <div><span className={labelClass}>{t('visitor.profil.department')}</span>
                    <p className="text-sm font-medium text-slate-800 dark:text-white">{form.departement || '—'}</p></div>
                  <div><span className={labelClass}>{t('visitor.profil.arrondissement')}</span>
                    <p className="text-sm font-medium text-slate-800 dark:text-white">{form.arrondissement || '—'}</p></div>
                </div>
              )}
              {editing && (
                <div className="mt-5 border-t border-slate-100 pt-5 dark:border-white/10">
                  <CameroonGeographyFields compact value={form} onChange={(value: any) => setForm((c: any) => ({ ...c, ...value }))} inputClass={inputClass} />
                </div>
              )}
            </Card>

            {role === 'patient' && (
              <Card title={t('visitor.profil.bloodGroup')} icon={Droplet}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label><span className={labelClass}>{t('visitor.profil.bloodGroup')}</span>
                    {editing ? <select className={inputClass} value={form.groupeSanguin} onChange={set('groupeSanguin')}>
                      <option value="">—</option>{bloodGroups.map((group) => <option key={group.value} value={group.value}>{group.label}</option>)}
                    </select> : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.groupeSanguin || '—'}</p>}</label>
                  <label><span className={labelClass}>{t('visitor.profil.allergies')}</span>
                    {editing
                      ? <TagEditor tags={form.allergies ?? []} onChange={(next) => setForm((c: any) => ({ ...c, allergies: next }))} placeholder={t('visitor.profil.allergyExample')} tone="danger" />
                      : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.allergies?.length ? form.allergies.join(', ') : t('visitor.profil.noAllergy')}</p>}</label>
                  <label className="sm:col-span-2 flex items-center gap-2.5">
                    <input type="checkbox" checked={form.grossesseDeclaree} onChange={set('grossesseDeclaree')} disabled={!editing} className="h-4 w-4 rounded-sm accent-[#0F8A6D]" />
                    <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('visitor.profil.pregnancyLabel')}</span>
                  </label>
                  {form.grossesseDeclaree && (
                    <label className="sm:col-span-2"><span className={labelClass}>{t('visitor.profil.pregnancyDate')}</span>
                      {editing ? <input type="date" className={inputClass} value={form.grossesseDeclareeDdr} onChange={set('grossesseDeclareeDdr')} />
                        : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.grossesseDeclareeDdr || '—'}</p>}</label>
                  )}
                </div>
              </Card>
            )}

            {role === 'patient' && (
              <Card title={t('visitor.profil.emergencyContacts')} icon={HeartPulse}>
                {editing ? (
                  <EmergencyContactsEditor
                    contacts={form.contactsUrgence ?? []}
                    onChange={(next) => setForm((c: any) => ({ ...c, contactsUrgence: next }))}
                    phoneCountry={phoneCountry}
                    onPhoneCountryChange={setPhoneCountry}
                  />
                ) : form.contactsUrgence.length === 0 ? (
                  <p className="text-sm text-slate-400">—</p>
                ) : (
                  <div className="space-y-2">
                    {form.contactsUrgence.map((contact: any, index: number) => (
                      <div key={index} className="flex items-center justify-between gap-3 rounded-md border border-slate-100 px-3 py-2.5 dark:border-white/10">
                        <span className="min-w-0 truncate text-sm font-medium text-slate-800 dark:text-white">{contact.nom || '—'}</span>
                        <span className="shrink-0 text-xs text-slate-500">{contact.lien || '—'} · {contact.telephone || '—'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {(role === 'personnel' || role === 'manager') && (
              <Card title={t('visitor.profil.positionTitle')} icon={BriefcaseBusiness}>
                <div className="grid gap-4 sm:grid-cols-2">
                  {role === 'personnel' && (
                    <label><span className={labelClass}>{t('visitor.profil.postType')}</span>
                      {editing ? <select className={inputClass} value={form.typePersonnel} onChange={set('typePersonnel')}>
                        {TYPES_PERSONNEL.map((type) => <option key={type} value={type}>{t(`visitor.profil.personnelTypes.${type}`, { defaultValue: type })}</option>)}
                      </select> : <p className="text-sm font-medium text-slate-800 dark:text-white">{t(`visitor.profil.personnelTypes.${form.typePersonnel}`, { defaultValue: form.typePersonnel })}</p>}</label>
                  )}
                  {role === 'manager' && (
                    <label><span className={labelClass}>{t('visitor.profil.facilityLabel')}</span>
                      {editing ? <input className={inputClass} value={form.etablissementNom} onChange={set('etablissementNom')} />
                        : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.etablissementNom || '—'}</p>}</label>
                  )}
                  <label><span className={labelClass}>{t('visitor.profil.functionNumber')}</span>
                    {editing ? <input className={inputClass} value={form.fonction} onChange={set('fonction')} />
                      : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.fonction || '—'}</p>}</label>
                  <label><span className={labelClass}>{t('visitor.profil.orderNumber')}</span>
                    {editing ? <input className={inputClass} value={form.numeroOrdre} onChange={set('numeroOrdre')} />
                      : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.numeroOrdre || '—'}</p>}</label>
                  {role === 'personnel' && profile.etablissement?.nom && (
                    <div className="sm:col-span-2 rounded-md bg-slate-50 p-3 dark:bg-white/5">
                      <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.establishment')}</p>
                      <p className="mt-1 text-sm font-medium text-slate-800 dark:text-white">{profile.etablissement.nom}</p>
                    </div>
                  )}
                </div>
              </Card>
            )}

            {role === 'personnel' && (
              <Card title={t('visitor.profil.documentsTitle')} icon={FileText}>
                <p className="mb-4 text-[13px] leading-6 text-slate-500 dark:text-slate-400">{t('visitor.profil.documentsHint')}</p>
                {documents.length > 0 && (
                  <div className="mb-4 space-y-2">
                    {documents.map((doc: any, index: number) => (
                      <div key={doc.id ?? index} className="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-2 text-sm dark:border-white/10">
                        <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">{doc.titre || doc.typeDocument || t('common.document')}</span>
                        <span className="text-[11px] text-slate-400">{doc.statut ?? ''}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <select value={documentType} onChange={(e) => setDocumentType(e.target.value)} className="h-10 rounded-md border border-slate-200 px-2 text-xs dark:border-white/10 dark:bg-white/5 dark:text-white">
                    {DOCUMENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md bg-[#0F2C52] px-4 text-xs font-semibold text-white">
                    {uploading === 'document' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                    {t('visitor.profil.addDocument')}
                    <input type="file" hidden accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadDocument(f); e.target.value = '' }} />
                  </label>
                </div>
              </Card>
            )}

            <Card title={t('visitor.profil.socialLabel')} icon={Globe}>
              <div className="grid gap-4 sm:grid-cols-2">
                {SOCIAL_FIELDS.map(([key, kind]) => (
                  <label key={key}><span className={labelClass}>{t(`visitor.fields.kind_${kind}`, { defaultValue: kind })}</span>
                    {editing
                      ? <UrlField kind={kind} value={form[key] ?? ''} onChange={(value) => setForm((c: any) => ({ ...c, [key]: value }))} inputClass={inputClass} />
                      : <p className="truncate text-sm font-medium text-slate-800 dark:text-white">{form[key] || '—'}</p>}</label>
                ))}
              </div>
            </Card>
          </div>

          <aside className="min-w-0 space-y-5">
            <Card title={t('visitor.profil.completion')} icon={Check}>
              <div className="space-y-2.5">
                {completionSteps.map((step) => (
                  <div key={step.key} className="flex items-center gap-2.5 text-sm">
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border ${step.done ? 'border-mint-300 bg-mint-50 text-mint-700 dark:border-mint-400/30 dark:bg-mint-400/10 dark:text-mint-300' : 'border-slate-200 text-slate-300 dark:border-white/10'}`}>
                      {step.done ? <Check className="h-3 w-3" /> : null}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">{t(`visitor.profil.completionStep.${step.key}`)}</span>
                  </div>
                ))}
              </div>
            </Card>

            {publicHref && (
              <Card title={t('visitor.profil.publicProfile')} icon={AtSign}>
                <p className="text-[13px] leading-6 text-slate-500 dark:text-slate-400">{t('visitor.profil.publicProfileHint', { defaultValue: 'Votre profil public présente vos informations professionnelles.' })}</p>
                <Link href={publicHref} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-xs font-semibold text-[#0F2C52] transition hover:bg-slate-50 dark:border-white/10 dark:text-white dark:hover:bg-white/5">
                  <Globe className="h-3.5 w-3.5" />{t('visitor.profil.viewPublicProfile', { defaultValue: 'Voir mon profil public' })}
                </Link>
              </Card>
            )}

            {role === 'manager' && (
              <Card title={t('visitor.profil.facilityLabel')} icon={MapPin}>
                <p className="text-[13px] leading-6 text-slate-500 dark:text-slate-400">{t('visitor.profil.introManager')}</p>
                <Link href="/espace-etablissement#dashboard-fiche" className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-xs font-semibold text-[#0F2C52] transition hover:bg-slate-50 dark:border-white/10 dark:text-white dark:hover:bg-white/5">
                  <BriefcaseBusiness className="h-3.5 w-3.5" />{t('visitor.profil.editFacility')}
                </Link>
              </Card>
            )}

            <Card title={t('visitor.profil.securityTitle')} icon={Lock}>
              <p className="text-[13px] leading-6 text-slate-500 dark:text-slate-400">{t('visitor.profil.securityHint', { defaultValue: 'Mot de passe, double authentification et appareils de confiance.' })}</p>
              <Link href={securityHref} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-xs font-semibold text-[#0F2C52] transition hover:bg-slate-50 dark:border-white/10 dark:text-white dark:hover:bg-white/5">
                <SecurityShield className="h-3.5 w-3.5" />{t('visitor.profil.editSecurity')}
              </Link>
            </Card>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-[12px] leading-6 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
              <p className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200"><MapPin className="h-3.5 w-3.5" />{form.region || t('visitor.profil.locationNotProvided')}</p>
              <p className="mt-1">{form.departement ? ` · ${form.departement}` : ''}{form.arrondissement ? ` · ${form.arrondissement}` : ''}</p>
              {profile.createdAt && <p className="mt-2">{t('visitor.profil.memberSince', { date: new Intl.DateTimeFormat(dateLocale, { month: 'long', year: 'numeric' }).format(new Date(profile.createdAt)) })}</p>}
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
