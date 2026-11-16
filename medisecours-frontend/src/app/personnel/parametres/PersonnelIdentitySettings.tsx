'use client'

import { useMemo, useRef, useState } from 'react'
import useSWR from 'swr'
import { LoaderCircle, Save } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import CameroonGeographyFields, { type GeographyValue } from '@/components/auth/CameroonGeographyFields'
import PhoneField from '@/components/forms/PhoneField'
import UrlField from '@/components/forms/UrlField'
import { useAuth } from '@/hooks/useAuth'
import { useToast } from '@/components/ui/Toast'
import { checkPhone, type CountryCode } from '@/lib/phone'
import { checkUrl, type UrlKind } from '@/lib/urlValidation'
import { apiErrorMessage } from '@/lib/apiError'

type SocialField = {
  key: 'siteWeb' | 'linkedinUrl' | 'facebookUrl' | 'instagramUrl' | 'xUrl' | 'tiktokUrl' | 'youtubeUrl'
  kind: UrlKind
}

const SOCIAL_FIELDS: SocialField[] = [
  { key: 'siteWeb', kind: 'website' },
  { key: 'linkedinUrl', kind: 'linkedin' },
  { key: 'facebookUrl', kind: 'facebook' },
  { key: 'instagramUrl', kind: 'instagram' },
  { key: 'xUrl', kind: 'x' },
  { key: 'tiktokUrl', kind: 'tiktok' },
  { key: 'youtubeUrl', kind: 'youtube' },
]

const inputClass =
  'min-h-12 w-full rounded-lg border border-[#D8D2C5] bg-[#FBFAF6] px-3.5 py-3 text-sm text-[#0F2C52] outline-none transition placeholder:text-[#96A1B0] focus:border-[#1E3A5F] focus:bg-white focus:ring-4 focus:ring-[#1E3A5F]/10 dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-white/35'

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function formFromUser(source: Record<string, unknown>) {
  return {
    prenom: stringValue(source.prenom),
    nom: stringValue(source.nom),
    telephone: stringValue(source.telephone),
    siteWeb: stringValue(source.siteWeb),
    linkedinUrl: stringValue(source.linkedinUrl),
    facebookUrl: stringValue(source.facebookUrl),
    instagramUrl: stringValue(source.instagramUrl),
    xUrl: stringValue(source.xUrl),
    tiktokUrl: stringValue(source.tiktokUrl),
    youtubeUrl: stringValue(source.youtubeUrl),
    region: stringValue(source.region),
    regionCode: stringValue(source.regionCode),
    departement: stringValue(source.departement),
    departementCode: stringValue(source.departementCode),
    arrondissement: stringValue(source.arrondissement),
    arrondissementCode: stringValue(source.arrondissementCode),
    latitude: typeof source.latitude === 'number' ? source.latitude : undefined,
    longitude: typeof source.longitude === 'number' ? source.longitude : undefined,
  }
}

/** Identité professionnelle éditable : coordonnées, localisation et liens publics. */
export default function PersonnelIdentitySettings() {
  const { t } = useTranslation()
  const { user, updateUser } = useAuth()
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('CM')
  const [form, setForm] = useState(() => formFromUser((user ?? {}) as Record<string, unknown>))
  const hydrated = useRef(false)
  useSWR<Record<string, unknown>>(
    user?.id ? `/api/users/${user.id}` : null,
    (url) => api.get(url).then((response) => response.data),
    {
      onSuccess: (payload) => {
        if (hydrated.current) return
        hydrated.current = true
        setForm(formFromUser(payload))
      },
    },
  )

  const geography = useMemo<GeographyValue>(() => ({
    region: form.region,
    regionCode: form.regionCode,
    departement: form.departement,
    departementCode: form.departementCode,
    arrondissement: form.arrondissement,
    arrondissementCode: form.arrondissementCode,
    latitude: form.latitude,
    longitude: form.longitude,
  }), [form])

  const update = (key: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const save = async () => {
    if (!user?.id) return
    if (form.telephone.trim() && checkPhone(form.telephone, phoneCountry).state !== 'valid') {
      toast.error(t('visitor.fields.phoneInvalid', { country: phoneCountry }))
      return
    }
    const invalidLink = SOCIAL_FIELDS.find(
      (field) => form[field.key].trim() && checkUrl(form[field.key], field.kind).state !== 'valid',
    )
    if (invalidLink) {
      toast.error(t('visitor.fields.urlInvalid'))
      return
    }
    setSaving(true)
    try {
      const payload: Record<string, unknown> = {
        prenom: form.prenom.trim() || null,
        nom: form.nom.trim() || null,
        telephone: form.telephone.trim() || null,
        siteWeb: form.siteWeb.trim() || null,
        linkedinUrl: form.linkedinUrl.trim() || null,
        facebookUrl: form.facebookUrl.trim() || null,
        instagramUrl: form.instagramUrl.trim() || null,
        xUrl: form.xUrl.trim() || null,
        tiktokUrl: form.tiktokUrl.trim() || null,
        youtubeUrl: form.youtubeUrl.trim() || null,
        region: form.region || null,
        regionCode: form.regionCode || null,
        departement: form.departement || null,
        departementCode: form.departementCode || null,
        arrondissement: form.arrondissement || null,
        arrondissementCode: form.arrondissementCode || null,
        latitude: form.latitude ?? null,
        longitude: form.longitude ?? null,
      }
      const { data: updated } = await api.patch(`/api/users/${user.id}`, payload, {
        headers: { 'Content-Type': 'application/merge-patch+json' },
      })
      updateUser({ ...user, ...updated })
      toast.success(t('personnel.parametres.identiteSucces'))
    } catch (error) {
      toast.error(apiErrorMessage(error, t('personnel.parametres.identiteEchec')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="rounded-2xl border border-[#E1DCD0] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#0F2C52] dark:text-white">
            {t('personnel.parametres.identiteTitre')}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#6B7789] dark:text-white/55">
            {t('personnel.parametres.identiteDescription')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 text-sm font-semibold text-white transition hover:bg-[#142B44] disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-700"
        >
          {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          {saving ? t('personnel.parametres.enregistrement') : t('personnel.parametres.enregistrer')}
        </button>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="block text-xs font-semibold text-[#33475B] dark:text-white/70">
          {t('personnel.parametres.prenom')}
          <input value={form.prenom} onChange={(event) => update('prenom', event.target.value)} className={`${inputClass} mt-1.5`} autoComplete="given-name" />
        </label>
        <label className="block text-xs font-semibold text-[#33475B] dark:text-white/70">
          {t('personnel.parametres.nom')}
          <input value={form.nom} onChange={(event) => update('nom', event.target.value)} className={`${inputClass} mt-1.5`} autoComplete="family-name" />
        </label>
      </div>

      <div className="mt-4">
        <label className="mb-1.5 block text-xs font-semibold text-[#33475B] dark:text-white/70">
          {t('personnel.parametres.telephone')}
        </label>
        <PhoneField
          value={form.telephone}
          onChange={(telephone) => update('telephone', telephone)}
          country={phoneCountry}
          onCountryChange={setPhoneCountry}
          inputClass={inputClass}
        />
      </div>

      <div className="mt-6">
        <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.parametres.localisation')}</h3>
        <div className="mt-3">
          <CameroonGeographyFields
            value={geography}
            onChange={(next) => setForm((current) => ({ ...current, ...next }))}
            inputClass={inputClass}
            compact
          />
        </div>
      </div>

      <div className="mt-6">
        <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">{t('personnel.parametres.liensPublics')}</h3>
        <p className="mt-1 text-xs leading-5 text-[#6B7789] dark:text-white/50">{t('personnel.parametres.liensPublicsAide')}</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {SOCIAL_FIELDS.map((field) => (
            <UrlField
              key={field.key}
              kind={field.kind}
              value={form[field.key]}
              onChange={(value) => update(field.key, value)}
              label={t(`personnel.parametres.lien_${field.key}`)}
              inputClass={inputClass}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
