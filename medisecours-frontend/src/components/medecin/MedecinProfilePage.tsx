'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import SecurityShield from '../security/SecurityShield'
import VerifiedMark from '../ui/VerifiedMark'
import MediaCropModal from '../forms/MediaCropModal'
import {
  AtSign, BadgeCheck, BriefcaseBusiness, Camera, Check, Clock3, Edit3,
  Globe, ImagePlus, Loader2, Lock, MapPin, Save, Trash2, X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../ui/Toast'
import { useMedicalCatalogue } from '../../hooks/useMedicalCatalogue'
import CatalogueSelect from '../ui/CatalogueSelect'
import CameroonGeographyFields from '../auth/CameroonGeographyFields'
import QuartierAutocomplete from '../auth/QuartierAutocomplete'
import PhoneField from '../forms/PhoneField'
import UrlField from '../forms/UrlField'
import { checkPhone, countryFromPhone, e164Phone, type CountryCode } from '../../lib/phone'
import { resolveImgPath } from '../../lib/config'
import { apiErrorMessage } from '../../lib/apiError'

const SOCIAL_FIELDS = [
  ['siteWeb', 'website'],
  ['linkedinUrl', 'linkedin'],
  ['facebookUrl', 'facebook'],
  ['instagramUrl', 'instagram'],
  ['xUrl', 'x'],
  ['tiktokUrl', 'tiktok'],
  ['youtubeUrl', 'youtube'],
] as const

const DAYS = [
  ['lundi', 'medecin.dayFull.lundi'], ['mardi', 'medecin.dayFull.mardi'],
  ['mercredi', 'medecin.dayFull.mercredi'], ['jeudi', 'medecin.dayFull.jeudi'],
  ['vendredi', 'medecin.dayFull.vendredi'], ['samedi', 'medecin.dayFull.samedi'],
  ['dimanche', 'medecin.dayFull.dimanche'],
] as const

function formFromUser(user: any) {
  return {
    prenom: user?.prenom ?? '',
    nom: user?.nom ?? '',
    telephone: user?.telephone ?? '',
    dateNaissance: user?.dateNaissance ? String(user.dateNaissance).slice(0, 10) : '',
    sexe: user?.sexe ?? '',
    quartier: user?.quartier ?? '',
    specialite: user?.specialite ?? '',
    numeroOrdre: user?.numeroOrdre ?? '',
    disponibilitesTexte: user?.disponibilitesTexte ?? '',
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
  }
}

const inputClass = 'h-11 w-full rounded-md border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white'
const labelClass = 'mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-slate-300'

function SectionCard({ title, icon: Icon, children }: { title: string; icon: any; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-slate-200 bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-slate-900/50">
      <h2 className="mb-5 flex items-center gap-2 text-[15px] font-semibold text-[#0F2C52] dark:text-white">
        <Icon className="h-4 w-4 shrink-0 text-mint-600 dark:text-mint-300" />
        {title}
      </h2>
      {children}
    </section>
  )
}

export default function MedecinProfilePage() {
  const { t, i18n } = useTranslation()
  const { user, updateUser } = useAuth()
  const toast = useToast()
  const { specialities } = useMedicalCatalogue()
  const avatarRef = useRef<HTMLInputElement | null>(null)
  const coverRef = useRef<HTMLInputElement | null>(null)
  const synced = useRef(false)

  const [form, setForm] = useState<any>(() => formFromUser(user))
  const [slots, setSlots] = useState<any[]>(() => Array.isArray(user?.disponibilites) ? user.disponibilites : [])
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>(() => countryFromPhone(user?.telephone))
  const [uploading, setUploading] = useState<'avatar' | 'cover' | null>(null)
  const [cropTarget, setCropTarget] = useState<{ kind: 'avatar' | 'cover'; file: File } | null>(null)

  const { data: fresh } = useSWR<any>(user?.id ? `/api/users/${user.id}` : null)

  useEffect(() => {
    if (!fresh || synced.current) return
    synced.current = true
    setForm(formFromUser(fresh))
    setPhoneCountry(countryFromPhone(fresh.telephone))
    if (Array.isArray(fresh.disponibilites)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSlots(fresh.disponibilites)
    }
    updateUser(fresh)
  }, [fresh, updateUser])

  const profile = { ...(user ?? {}), ...(fresh ?? {}) }
  const set = (key: string) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((current: any) => ({ ...current, [key]: event.target.value }))

  const checks = useMemo(() => [
    Boolean(form.prenom), Boolean(form.nom), Boolean(form.telephone), Boolean(form.specialite),
    Boolean(form.numeroOrdre), slots.length > 0, Boolean(profile.photoProfil), Boolean(profile.photoCouverture),
  ], [form, slots, profile])
  const completion = Math.round((checks.filter(Boolean).length / checks.length) * 100)

  const handleSave = async () => {
    const phone = e164Phone(form.telephone, phoneCountry)
    if (form.telephone.trim() && !phone) {
      toast.error(t('visitor.fields.phoneInvalid', { country: phoneCountry }))
      return
    }
    setSaving(true)
    try {
      const payload: any = {
        telephone: phone,
        dateNaissance: form.dateNaissance || null,
        sexe: form.sexe || null,
        prenom: form.prenom.trim() || null,
        nom: form.nom.trim() || null,

        quartier: form.quartier.trim() || null,
        specialite: form.specialite.trim() || null,
        numeroOrdre: form.numeroOrdre.trim() || null,
        disponibilitesTexte: form.disponibilitesTexte.trim() || null,
        disponibilites: slots,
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

  const addSlot = (jour: string, debut: string, fin: string) => {
    if (!debut || !fin || debut >= fin) return
    setSlots((current) => [...current, { jour, debut, fin }])
  }

  const initials = `${profile.prenom?.[0] ?? ''}${profile.nom?.[0] ?? ''}`.toUpperCase() || 'MD'
  const specialityLabel = form.specialite || t('visitor.profil.specialityNotProvided')
  const dateLocale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  return (
    <div className="min-h-[calc(100dvh-65px)] w-full bg-[#F7FAFC] px-1.5 py-5 sm:px-2.5 lg:px-3 dark:bg-[#0a1622]">
      <div className="mx-auto w-full max-w-none">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#0F2C52] dark:text-white sm:text-3xl">
              {t('visitor.profil.titleDoctorPersonal', { specialite: specialityLabel })}
            </h1>
            <p className="mt-2 text-[15px] leading-7 text-slate-500 dark:text-slate-400">{t('visitor.profil.introStaff')}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {editing && (
              <button type="button" onClick={() => { setEditing(false); setForm(formFromUser(profile)); setSlots(Array.isArray(profile.disponibilites) ? profile.disponibilites : []) }}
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

        {/* Bannière et identité */}
        <section className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900/50">
          <div className="relative h-48 sm:h-56 lg:h-64">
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
              onChange={(event) => { requestImage('cover', event.target.files?.[0]); event.target.value = '' }} />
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
                  onChange={(event) => { requestImage('avatar', event.target.files?.[0]); event.target.value = '' }} />
                <MediaCropModal
                  file={cropTarget?.file ?? null}
                  variant={cropTarget?.kind ?? 'avatar'}
                  onCancel={() => setCropTarget(null)}
                  onApply={(file) => void uploadCroppedImage(file)}
                />
              </div>
              <div className="min-w-0 flex-1 pb-1">
                <h2 className="mt-3 break-words font-display text-2xl font-semibold tracking-tight text-[#0F2C52] dark:text-white sm:text-3xl">
                  Dr {profile.prenom} {profile.nom}
                  {profile.estValide ? <VerifiedMark className="ml-2 inline-block h-5 w-5 align-middle" label={t('visitor.profil.verifiedAccount')} /> : null}
                </h2>
                <p className="mt-1 break-all text-sm text-slate-500 dark:text-slate-400">{profile.email}</p>
              </div>
              <div className="shrink-0 pb-1 text-right">
                <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.completion')}</p>
                <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#0F8A6D]">{completion}%</p>
              </div>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-slate-100 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.speciality')}</p>
                <p className="mt-1 break-words text-sm font-semibold text-slate-800 dark:text-white">{form.specialite || t('visitor.profil.specialityNotProvided')}</p>
              </div>
              <div className="rounded-md border border-slate-100 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.orderNumber')}</p>
                <p className="mt-1 break-words text-sm font-semibold text-slate-800 dark:text-white">{form.numeroOrdre || t('visitor.profil.notProvided')}</p>
              </div>
              <div className="rounded-md border border-slate-100 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.mainContact')}</p>
                <p className="mt-1 break-words text-sm font-semibold text-slate-800 dark:text-white">{form.telephone || t('visitor.profil.phoneNotProvided')}</p>
              </div>
            </div>
          </div>
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-5">
            <SectionCard title={t('visitor.profil.identity')} icon={BadgeCheck}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label><span className={labelClass}>{t('visitor.profil.firstName', { defaultValue: 'Prénom' })}</span>
                  {editing ? <input className={inputClass} value={form.prenom} onChange={set('prenom')} /> : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.prenom || '—'}</p>}</label>
                <label><span className={labelClass}>{t('visitor.profil.lastName', { defaultValue: 'Nom' })}</span>
                  {editing ? <input className={inputClass} value={form.nom} onChange={set('nom')} /> : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.nom || '—'}</p>}</label>
                <label className="sm:col-span-2"><span className={labelClass}>{t('visitor.profil.email')}</span>
                  <p className="flex items-center gap-2 break-all text-sm font-medium text-slate-800 dark:text-white">
                    <AtSign className="h-3.5 w-3.5 shrink-0 text-slate-400" />{profile.email || '—'}
                  </p></label>
                <label className="sm:col-span-2"><span className={labelClass}>{t('visitor.profil.phoneLabel', { defaultValue: 'Téléphone' })}</span>
                  {editing
                    ? <PhoneField value={form.telephone} onChange={(value) => setForm((c: any) => ({ ...c, telephone: value }))} country={phoneCountry} onCountryChange={setPhoneCountry} />
                    : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.telephone || '—'}</p>}</label>
                <label><span className={labelClass}>{t('visitor.profil.birthDate')}</span>
                  {editing ? <input type="date" className={inputClass} value={form.dateNaissance ?? ''} onChange={set('dateNaissance')} /> : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.dateNaissance ? new Date(form.dateNaissance).toLocaleDateString('fr-FR') : '—'}</p>}</label>
                <label><span className={labelClass}>{t('visitor.profil.gender')}</span>
                  {editing ? (
                    <select className={inputClass} value={form.sexe ?? ''} onChange={(e) => setForm((c: any) => ({ ...c, sexe: e.target.value }))}>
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
                  <CameroonGeographyFields compact value={form} onChange={(value: any) => setForm((current: any) => ({ ...current, ...value }))} inputClass={inputClass} />
                </div>
              )}
            </SectionCard>

            <SectionCard title={t('visitor.profil.practice')} icon={BriefcaseBusiness}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="sm:col-span-2"><span className={labelClass}>{t('visitor.profil.speciality')}</span>
                  {editing ? <CatalogueSelect value={form.specialite} onChange={(value) => setForm((c: any) => ({ ...c, specialite: value }))} options={specialities} placeholder={t('visitor.profil.specialityExample')} />
                    : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.specialite || '—'}</p>}</label>
                <label><span className={labelClass}>{t('visitor.profil.orderNumber')}</span>
                  {editing ? <input className={inputClass} value={form.numeroOrdre} onChange={set('numeroOrdre')} placeholder={t('visitor.profil.orderNumberHint')} /> : <p className="text-sm font-medium text-slate-800 dark:text-white">{form.numeroOrdre || '—'}</p>}</label>
                <label><span className={labelClass}>{t('visitor.profil.specialities')}</span>
                  <p className="break-words text-sm font-medium text-slate-800 dark:text-white">
                    {Array.isArray(profile.specialites) && profile.specialites.length > 0 ? profile.specialites.join(', ') : '—'}
                  </p></label>
                <label><span className={labelClass}>{t('visitor.profil.establishment')}</span>
                  <p className="break-words text-sm font-medium text-slate-800 dark:text-white">
                    {profile.etablissementActif?.nom || '—'}
                  </p></label>
                <label><span className={labelClass}>{t('visitor.profil.availability')}</span>
                  <p className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-white">
                    <Clock3 className="h-4 w-4 text-mint-600" />{slots.length} {t('visitor.profil.availability', { defaultValue: 'créneaux' }).toLowerCase()}
                  </p></label>
                <label className="sm:col-span-2"><span className={labelClass}>{t('visitor.profil.availabilityText')}</span>
                  {editing ? <textarea rows={3} className={`${inputClass} h-auto py-2.5`} value={form.disponibilitesTexte} onChange={set('disponibilitesTexte')} placeholder={t('visitor.profil.availabilityTextHint')} />
                    : <p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-200">{form.disponibilitesTexte || '—'}</p>}</label>
              </div>

              {editing && (
                <div className="mt-5 border-t border-slate-100 pt-5 dark:border-white/10">
                  <p className="mb-3 text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('visitor.profil.availability')}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {DAYS.map(([day, key]) => (
                      <div key={day} className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 dark:border-white/10">
                        <span className="w-20 shrink-0 text-xs font-semibold capitalize text-slate-600 dark:text-slate-300">{t(key)}</span>
                        <SlotEditor day={day} slots={slots.filter((slot: any) => slot.jour === day)} onAdd={addSlot}
                          onRemove={(index) => setSlots((current) => {
                            const copy = [...current]
                            let seen = -1
                            const target = copy.findIndex((slot: any) => {
                              if (slot.jour !== day) return false
                              seen += 1
                              return seen === index
                            })
                            if (target >= 0) copy.splice(target, 1)
                            return copy
                          })} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </SectionCard>

            <SectionCard title={t('visitor.profil.socialLabel')} icon={Globe}>
              <div className="grid gap-4 sm:grid-cols-2">
                {SOCIAL_FIELDS.map(([key, kind]) => (
                  <label key={key}><span className={labelClass}>{kind === 'website' ? t('personnel.parametres.lien_siteWeb', { defaultValue: 'Site web' }) : kind.charAt(0).toUpperCase() + kind.slice(1)}</span>
                    {editing
                      ? <UrlField kind={kind} value={form[key] ?? ''} onChange={(value) => setForm((c: any) => ({ ...c, [key]: value }))} inputClass={inputClass} label={undefined} />
                      : <p className="truncate text-sm font-medium text-slate-800 dark:text-white">{form[key] || '—'}</p>}</label>
                ))}
              </div>
            </SectionCard>
          </div>

          <aside className="min-w-0 space-y-5">
            <SectionCard title={t('visitor.profil.completion')} icon={Check}>
              <div className="space-y-2.5">
                {checks.map((done, index) => (
                  <div key={index} className="flex items-center gap-2.5 text-sm">
                    <span className={`flex h-5 w-5 items-center justify-center rounded-sm border ${done ? 'border-mint-300 bg-mint-50 text-mint-700 dark:border-mint-400/30 dark:bg-mint-400/10 dark:text-mint-300' : 'border-slate-200 text-slate-300 dark:border-white/10'}`}>
                      {done ? <Check className="h-3 w-3" /> : null}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">{index + 1}. {t(`visitor.profil.check${index + 1}`, { defaultValue: ['Identité', 'Nom complet', 'Téléphone', 'Spécialité', 'Numéro d’ordre', 'Disponibilités', 'Photo de profil', 'Bannière de couverture'][index] ?? '' })}</span>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard title={t('visitor.profil.publicProfile')} icon={AtSign}>
              <p className="text-[13px] leading-6 text-slate-500 dark:text-slate-400">{t('visitor.profil.publicProfileHint', { defaultValue: 'Votre profil public présente vos informations professionnelles aux patients.' })}</p>
              {profile.id && (
                <Link href={`/medecins/${profile.id}`} className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-xs font-semibold text-[#0F2C52] transition hover:bg-slate-50 dark:border-white/10 dark:text-white dark:hover:bg-white/5">
                  <Globe className="h-3.5 w-3.5" />{t('visitor.profil.viewPublicProfile', { defaultValue: 'Voir mon profil public' })}
                </Link>
              )}
            </SectionCard>

            <SectionCard title={t('visitor.profil.securityTitle')} icon={Lock}>
              <p className="text-[13px] leading-6 text-slate-500 dark:text-slate-400">{t('visitor.profil.securityHint', { defaultValue: 'Mot de passe, double authentification et appareils de confiance.' })}</p>
              <Link href="/medecin/securite" className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-xs font-semibold text-[#0F2C52] transition hover:bg-slate-50 dark:border-white/10 dark:text-white dark:hover:bg-white/5">
                <SecurityShield className="h-3.5 w-3.5" />{t('visitor.profil.manageSecurity', { defaultValue: 'Gérer la sécurité' })}
              </Link>
            </SectionCard>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-[12px] leading-6 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
              <p className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200"><MapPin className="h-3.5 w-3.5" />{t('visitor.profil.locationNotProvided')}</p>
              <p className="mt-1">{form.region || '—'}{form.departement ? ` · ${form.departement}` : ''}{form.arrondissement ? ` · ${form.arrondissement}` : ''}</p>
              {profile.createdAt && (
                <p className="mt-2">{t('visitor.profil.memberSince', { date: new Intl.DateTimeFormat(dateLocale, { month: 'long', year: 'numeric' }).format(new Date(profile.createdAt)) })}</p>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}

function SlotEditor({ day, slots, onAdd, onRemove }: {
  day: string
  slots: Array<{ debut: string; fin: string }>
  onAdd: (day: string, debut: string, fin: string) => void
  onRemove: (index: number) => void
}) {
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
      {slots.map((slot, index) => (
        <span key={`${slot.debut}-${slot.fin}-${index}`} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] tabular-nums text-slate-700 dark:bg-white/10 dark:text-slate-200">
          {slot.debut}–{slot.fin}
          <button type="button" onClick={() => onRemove(index)} aria-label="Retirer" className="text-slate-400 hover:text-red-500"><X className="h-3 w-3" /></button>
        </span>
      ))}
      <input type="time" value={debut} onChange={(e) => setDebut(e.target.value)} className="w-[92px] rounded-md border border-slate-200 px-1.5 py-1 text-[11px] dark:border-white/10 dark:bg-white/5 dark:text-white" aria-label="Début" />
      <input type="time" value={fin} onChange={(e) => setFin(e.target.value)} className="w-[92px] rounded-md border border-slate-200 px-1.5 py-1 text-[11px] dark:border-white/10 dark:bg-white/5 dark:text-white" aria-label="Fin" />
      <button type="button" onClick={() => { onAdd(day, debut, fin); setDebut(''); setFin('') }} className="flex h-6 w-6 items-center justify-center rounded-md bg-[#0F2C52] text-white transition hover:bg-[#173A67]"><Check className="h-3 w-3" /></button>
    </div>
  )
}
