'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import {
  Camera, Edit3, Save, X, Phone, MapPin, Droplet,
  HeartPulse, Siren, Plus, Stethoscope, BadgeCheck, CalendarClock, Lock, AlertTriangle,
  CheckCircle2, AlertCircle, Info, Flag, Clock3, MessageSquareText, XCircle, Eye,
  ChevronRight, Moon, Sun, ShieldCheck, UserRound, Globe, Star,
} from 'lucide-react'
import useSWR from 'swr'
import api from '@/api/axios'
import { useAuth } from '@/hooks/useAuth'
import { useTheme } from '@/hooks/useTheme'
import { useToast } from '@/components/ui/Toast'
import { resolveImgPath } from '@/lib/config'
import { fetcher } from '@/lib/fetcher'
import EmptyState from '@/components/ui/EmptyState'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import Modal from '@/components/ui/Modal'
import { useTranslation } from 'react-i18next'
import CameroonGeographyFields, { type GeographyValue } from '@/components/auth/CameroonGeographyFields'
import PhoneField from '@/components/forms/PhoneField'
import UrlField from '@/components/forms/UrlField'
import { checkPhone, phoneExample, type CountryCode } from '@/lib/phone'
import { checkUrl } from '@/lib/urlValidation'
import type { TFunction } from 'i18next'

import { apiErrorMessage } from '@/lib/apiError'
import { securityPathForUser } from '@/lib/auth-routing'
const GROUPES_SANGUINS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const PHONE_EXAMPLE = '+237 6 12 34 56 78'

type ReportStatus = 'NOUVEAU' | 'EN_COURS' | 'TRAITE' | 'REJETE'

interface PatientReport {
  id: number
  motif: string
  description: string
  statut: ReportStatus
  noteAdmin?: string | null
  createdAt: string
  updatedAt: string
  traiteAt?: string | null
  medecin?: {
    id?: string
    nom?: string | null
    prenom?: string | null
    specialite?: string | null
  } | null
}

const REPORT_REASON_LABELS: Record<string, string> = {
  COMPORTEMENT_INAPPROPRIE: 'visitor.profil.reasonComportement',
  FAUSSE_INFORMATION: 'visitor.profil.reasonFausseInfo',
  HARCELEMENT: 'visitor.profil.reasonHarcelement',
  NEGLIGENCE: 'visitor.profil.reasonNegligence',
  FRAUDE: 'visitor.profil.reasonFraude',
  AUTRE: 'visitor.profil.reasonAutre',
}

const REPORT_STATUS_META: Record<ReportStatus, {
  labelKey: string
  className: string
  icon: typeof Flag
}> = {
  NOUVEAU: {
    labelKey: 'visitor.profil.statusReceived',
    className: 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200',
    icon: Flag,
  },
  EN_COURS: {
    labelKey: 'visitor.profil.statusReviewing',
    className: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200',
    icon: Clock3,
  },
  TRAITE: {
    labelKey: 'visitor.profil.statusProcessed',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200',
    icon: CheckCircle2,
  },
  REJETE: {
    labelKey: 'visitor.profil.statusRejected',
    className: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200',
    icon: XCircle,
  },
}

/** Rôle ciblé par la page — déduit des rôles du compte si absent. */
export type ProfileRole = 'patient' | 'medecin' | 'personnel'

const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const

function profileRoleOf(user: any, role?: ProfileRole): ProfileRole {
  if (role) return role
  const roles: string[] = user?.roles ?? []
  if (roles.includes('ROLE_MEDECIN')) return 'medecin'
  if (roles.includes('ROLE_PERSONNEL')) return 'personnel'
  return 'patient'
}

function validatePhone(v: string, t: TFunction, country: CountryCode = 'CM'): { ok: boolean; message: string } | null {
  const value = v.trim()
  if (value === '') return null
  return checkPhone(value, country).state === 'valid'
    ? { ok: true, message: t('visitor.profil.phoneValid') }
    : { ok: false, message: t('visitor.profil.phoneInvalid', { example: phoneExample(country, true) }) }
}

function isFilled(v: unknown): boolean {
  return typeof v === 'string' && v.trim().length > 0
}

function formFromUser(user: any) {
  return {
    prenom: typeof user?.prenom === 'string' ? user.prenom : '',
    nom: typeof user?.nom === 'string' ? user.nom : '',
    telephone: typeof user?.telephone === 'string' ? user.telephone : '',
    quartier: typeof user?.quartier === 'string' ? user.quartier : '',
    groupeSanguin: typeof user?.groupeSanguin === 'string' ? user.groupeSanguin : '',
    allergies: Array.isArray(user?.allergies) ? [...user.allergies] : [],
    contactsUrgence: Array.isArray(user?.contactsUrgence)
      ? user.contactsUrgence.map((c: any) => ({ nom: c?.nom || '', telephone: c?.telephone || '', lien: c?.lien || '' }))
      : [],
    specialite: typeof user?.specialite === 'string' ? user.specialite : '',
    disponibilitesTexte: typeof user?.disponibilitesTexte === 'string' ? user.disponibilitesTexte : '',
    siteWeb: typeof user?.siteWeb === 'string' ? user.siteWeb : '',
    linkedinUrl: typeof user?.linkedinUrl === 'string' ? user.linkedinUrl : '',
    facebookUrl: typeof user?.facebookUrl === 'string' ? user.facebookUrl : '',
    instagramUrl: typeof user?.instagramUrl === 'string' ? user.instagramUrl : '',
    xUrl: typeof user?.xUrl === 'string' ? user.xUrl : '',
    tiktokUrl: typeof user?.tiktokUrl === 'string' ? user.tiktokUrl : '',
    youtubeUrl: typeof user?.youtubeUrl === 'string' ? user.youtubeUrl : '',
    region: user?.region || '',
    regionCode: user?.regionCode || '',
    departement: user?.departement || '',
    departementCode: user?.departementCode || '',
    arrondissement: user?.arrondissement || '',
    arrondissementCode: user?.arrondissementCode || '',
    latitude: user?.latitude,
    longitude: user?.longitude,
  }
}

function Card({ accent = '', className = '', children }: { accent?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`bg-white dark:bg-primary-700/40 border border-slate-100 dark:border-white/10 rounded-2xl p-5 transition ${accent} ${className}`}>
      {children}
    </div>
  )
}

function CardHeading({ icon, title }: {
  icon: ReactNode
  title: string
}) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <span className="shrink-0 text-primary-600 dark:text-mint-300" aria-hidden="true">{icon}</span>
      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">{title}</h2>
    </div>
  )
}

function FieldRow({ icon, label, value, placeholder, emptyLabel, editing, onChange, onValueChange, onRequestEdit, inputMode, hint, validation, phoneCountry, onPhoneCountryChange }: {
  icon: ReactNode
  label: string
  value: string
  placeholder?: string
  emptyLabel?: string
  editing: boolean
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void
  onValueChange?: (value: string) => void
  onRequestEdit: () => void
  inputMode?: 'text' | 'tel'
  hint?: string
  validation?: (v: string) => { ok: boolean; message: string } | null
  phoneCountry?: CountryCode
  onPhoneCountryChange?: (country: CountryCode) => void
}) {
  const { t } = useTranslation()
  const filled = isFilled(value)
  const feedback = editing && validation ? validation(value) : null
  const inputBorder = feedback
    ? feedback.ok
      ? 'border-emerald-300 focus:ring-emerald-500 focus:border-emerald-500'
      : 'border-red-300 focus:ring-red-500 focus:border-red-500'
    : 'border-slate-200 focus:ring-primary-500 focus:border-primary-500'
  return (
    <div className="flex items-start gap-3">
      <span className="mt-1 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true">
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-300">{label}</p>
        {editing ? (
          phoneCountry && onValueChange ? (
            <div className="mt-1">
              <PhoneField
                value={value || ''}
                onChange={onValueChange}
                country={phoneCountry}
                onCountryChange={onPhoneCountryChange ?? (() => {})}
                hint={hint}
                inputClass="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-primary-900/40 dark:text-sable"
              />
            </div>
          ) : (
            <>
              <input
                value={value || ''}
                onChange={onChange}
                placeholder={placeholder}
                inputMode={inputMode}
                className={`w-full mt-1 px-3 py-2.5 rounded-xl border bg-slate-50/50 dark:bg-primary-900/40 text-sm text-slate-800 dark:text-sable focus:outline-none focus:ring-2 transition-colors ${inputBorder}`}
              />
              {validation && (
                <p className={`mt-1.5 flex items-center gap-1.5 text-xs font-medium ${feedback ? (feedback.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400') : 'text-slate-400'}`}>
                  {feedback ? (
                    feedback.ok ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : <Info className="w-3.5 h-3.5 shrink-0" />}
                  {feedback ? feedback.message : hint}
                </p>
              )}
            </>
          )
        ) : filled ? (
          <p className="mt-1.5 text-sm font-medium text-slate-700 dark:text-sable break-words">{value}</p>
        ) : (
          <button
            onClick={onRequestEdit}
            className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-slate-300 dark:text-slate-400 hover:text-primary-500 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> {emptyLabel || t('visitor.profil.notProvided')}
          </button>
        )}
      </div>
    </div>
  )
}

function TagEditor({ tags, onChange, placeholder }: {
  tags: string[]
  onChange: (next: string[]) => void
  placeholder?: string
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const add = () => {
    const v = draft.trim()
    if (v && !tags.includes(v)) onChange([...tags, v])
    setDraft('')
  }
  return (
    <div className="mt-1 space-y-2">
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
          placeholder={placeholder}
          className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-primary-900/40 text-sm text-slate-800 dark:text-sable focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-shadow"
        />
        <button type="button" onClick={add} className="shrink-0 px-3 rounded-xl bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold transition-colors">{t('visitor.profil.addTag')}</button>
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag, i) => (
            <span key={i} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 text-sm font-medium border border-red-100 dark:border-red-500/20">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {tag}
              <button type="button" onClick={() => onChange(tags.filter((_, j) => j !== i))} className="text-red-400 hover:text-red-600" title={t('visitor.profil.remove')}>
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function ContactsEditor({ contacts, onChange }: {
  contacts: Array<{ nom: string; telephone: string; lien: string }>
  onChange: (next: Array<{ nom: string; telephone: string; lien: string }>) => void
}) {
  const { t } = useTranslation()
  const update = (i: number, key: 'nom' | 'telephone' | 'lien', v: string) =>
    onChange(contacts.map((c, j) => (j === i ? { ...c, [key]: v } : c)))
  const remove = (i: number) => onChange(contacts.filter((_, j) => j !== i))
  return (
    <div className="mt-1 space-y-3">
      {contacts.map((c, i) => (
        <div key={i} className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-primary-900/40 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-300 ">{t('visitor.profil.contactNumber', { number: i + 1 })}</p>
            <button type="button" onClick={() => remove(i)} className="p-1 text-red-400 hover:text-red-600" title={t('visitor.profil.delete')}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            value={c.nom}
            onChange={(e) => update(i, 'nom', e.target.value)}
            placeholder={t('visitor.profil.contactName')}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-primary-900/40 text-sm text-slate-800 dark:text-sable focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-shadow"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <input
                value={c.telephone}
                onChange={(e) => update(i, 'telephone', e.target.value)}
                placeholder={t('visitor.profil.contactPhone', { example: PHONE_EXAMPLE })}
                inputMode="tel"
                className={`w-full px-3 py-2 rounded-lg border bg-white dark:bg-primary-900/40 text-sm text-slate-800 dark:text-sable focus:outline-none focus:ring-2 transition-shadow ${(() => {
                  const fb = validatePhone(c.telephone, t)
                  return fb ? (fb.ok ? 'border-emerald-300 focus:ring-emerald-500 focus:border-emerald-500' : 'border-red-300 focus:ring-red-500 focus:border-red-500') : 'border-slate-200 focus:ring-primary-500 focus:border-primary-500'
                })()}`}
              />
              {(() => {
                const fb = validatePhone(c.telephone, t)
                return (
                  <p className={`mt-1 flex items-center gap-1.5 text-xs font-medium ${fb ? (fb.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400') : 'text-slate-400'}`}>
                    {fb ? (
                      fb.ok ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    ) : <Info className="w-3.5 h-3.5 shrink-0" />}
                    {fb ? fb.message : t('visitor.profil.phoneExpected', { example: PHONE_EXAMPLE })}
                  </p>
                )
              })()}
            </div>
            <input
              value={c.lien}
              onChange={(e) => update(i, 'lien', e.target.value)}
              placeholder={t('visitor.profil.contactLink')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-primary-900/40 text-sm text-slate-800 dark:text-sable focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-shadow"
            />
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...contacts, { nom: '', telephone: '', lien: '' }])}
        className="w-full flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border-2 border-dashed border-red-200 dark:border-red-500/20 text-red-400 hover:text-red-500 hover:border-red-300 transition-colors text-sm font-medium"
      >
        <Plus className="w-4 h-4" /> {t('visitor.profil.addContact')}
      </button>
    </div>
  )
}

function formatReportDate(value?: string | null, locale = 'fr-FR'): string {
  if (!value) return ''

  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function reportDateLocale(language: string): string {
  return language.startsWith('en') ? 'en-GB' : 'fr-FR'
}

function PatientReportCard({ report }: { report: PatientReport }) {
  const { t, i18n } = useTranslation()
  const status = REPORT_STATUS_META[report.statut] ?? REPORT_STATUS_META.NOUVEAU
  const StatusIcon = status.icon
  const doctorName = `Dr ${report.medecin?.prenom ?? ''} ${report.medecin?.nom ?? ''}`
    .replace(/\s+/g, ' ')
    .trim()
  const responseDate = report.traiteAt ?? report.updatedAt

  return (
    <article className="p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-slate-900 dark:text-white">
            {doctorName === 'Dr' ? t('visitor.profil.concernedDoctor') : doctorName}
          </p>
          <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-300">
            {report.medecin?.specialite || t('visitor.profil.specialityNotProvided')}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            {t('visitor.profil.sentOn', { date: formatReportDate(report.createdAt, reportDateLocale(i18n.language)) })}
          </p>
        </div>
        <span className={`inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${status.className}`}>
          <StatusIcon className="h-3.5 w-3.5" />
          {t(status.labelKey)}
        </span>
      </div>

      <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-4 dark:border-white/10 dark:bg-primary-900/40">
        <p className="text-[11px] font-semibold text-slate-400">
          {t(REPORT_REASON_LABELS[report.motif] ?? report.motif)}
        </p>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-200">
          {report.description}
        </p>
      </div>

      <div className={`mt-4 rounded-2xl border p-4 ${
        report.noteAdmin
          ? 'border-mint-200 bg-mint-50 dark:border-primary-500/20 dark:bg-primary-500/10'
          : 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/5'
      }`}>
        <div className="flex items-center gap-2">
          <MessageSquareText className={`h-4 w-4 ${report.noteAdmin ? 'text-primary-500 dark:text-mint-300' : 'text-slate-400'}`} />
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {t('visitor.profil.adminResponse')}
          </p>
        </div>
        {report.noteAdmin ? (
          <>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-200">
              {report.noteAdmin}
            </p>
            <p className="mt-3 text-xs text-slate-400">
              {t('visitor.profil.updatedOn', { date: formatReportDate(responseDate, reportDateLocale(i18n.language)) })}
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm leading-6 text-slate-500 dark:text-slate-300">
            {report.statut === 'NOUVEAU'
              ? t('visitor.profil.reportPending')
              : report.statut === 'EN_COURS'
                ? t('visitor.profil.reportReviewing')
                : t('visitor.profil.reportClosed')}
          </p>
        )}
      </div>
    </article>
  )
}

function PatientReportRow({
  report,
  onOpen,
}: {
  report: PatientReport
  onOpen: () => void
}) {
  const { t, i18n } = useTranslation()
  const status = REPORT_STATUS_META[report.statut] ?? REPORT_STATUS_META.NOUVEAU
  const StatusIcon = status.icon
  const doctorName = `Dr ${report.medecin?.prenom ?? ''} ${report.medecin?.nom ?? ''}`
    .replace(/\s+/g, ' ')
    .trim()

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/5 sm:px-5"
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${status.className}`}>
        <StatusIcon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
          {doctorName === 'Dr' ? t('visitor.profil.concernedDoctor') : doctorName}
        </span>
        <span className="mt-1 block truncate text-xs text-slate-500 dark:text-slate-300">
          {t(REPORT_REASON_LABELS[report.motif] ?? report.motif)}
          <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
          {new Date(report.createdAt).toLocaleDateString(reportDateLocale(i18n.language))}
        </span>
        <span className="mt-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-300 sm:hidden">
          {t(status.labelKey)}
        </span>
      </span>
      <span className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold sm:inline-flex ${status.className}`}>
        <StatusIcon className="h-3 w-3" />
        {t(status.labelKey)}
      </span>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors group-hover:bg-white group-hover:text-primary-500 dark:group-hover:bg-white/10">
        <Eye className="h-4 w-4" />
      </span>
    </button>
  )
}

const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/

function MfaStatusBlock() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const router = useRouter()
  const [mfa, setMfa] = useState<{ enabled: boolean; requireMfaForSensitive: boolean } | null>(null)

  useEffect(() => {
    let cancelled = false
    api.get('/api/security/overview')
      .then(({ data }) => {
        if (cancelled) return
        setMfa({
          enabled: Boolean(data?.mfa?.enabled),
          requireMfaForSensitive: Boolean(data?.settings?.requireMfaForSensitive),
        })
      })
      .catch(() => {
        if (!cancelled) setMfa(null)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const securityPath = securityPathForUser((user ?? {}) as { roles?: string[] })
  const enabled = mfa?.enabled ?? false

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-white/10">
      <div className="flex min-w-0 items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary-500 dark:text-mint-400" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-800 dark:text-sable">{t('security.twoFactor.title')}</p>
          <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-300">
            {enabled ? t('security.twoFactor.enabled') : t('security.twoFactor.disabled')}
            {mfa?.requireMfaForSensitive ? ` · ${t('security.settingsCard.requireMfa')}` : ''}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => router.push(securityPath)}
        className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:text-sable dark:hover:bg-white/5"
      >
        {t('security.pageTitle')}
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}

function AccountSecurityCard() {
  const { t } = useTranslation()
  const { user, logout } = useAuth()
  const toast = useToast()
  const router = useRouter()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)
  const [savingEmail, setSavingEmail] = useState(false)
  const [mfaCode, setMfaCode] = useState('')
  const [mfaRequired, setMfaRequired] = useState(false)

  // Si le compte exige un code pour les actions sensibles, on l'affiche d'emblée.
  useEffect(() => {
    let cancelled = false
    api.get('/api/security/overview')
      .then(({ data }) => {
        if (!cancelled && data?.settings?.requireMfaForSensitive === true && data?.mfa?.enabled) {
          setMfaRequired(true)
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const afterSensitiveChange = async (message: string) => {
    toast.success(message)
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setNewEmail('')
    setMfaCode('')
    setMfaRequired(false)
    try {
      await logout()
    } finally {
      router.push('/login?security=1')
    }
  }

  const handleSensitiveError = (error: any, fallback: string) => {
    const code = error?.response?.data?.code
    if (code === 'mfa_required' || code === 'mfa_failed') {
      setMfaRequired(true)
      toast.error(t('security.proof.mfaRequired'))
      return
    }
    toast.error(apiErrorMessage(error, fallback))
  }

  const submitPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (newPassword !== confirmPassword) {
      toast.error(t('visitor.profil.securityPasswordMismatch'))
      return
    }
    if (!PASSWORD_RE.test(newPassword)) {
      toast.error(t('visitor.profil.securityPasswordWeak'))
      return
    }
    if (mfaRequired && !mfaCode.trim()) {
      toast.error(t('security.proof.mfaRequired'))
      return
    }
    setSavingPassword(true)
    try {
      await api.post('/api/auth/change-password', { currentPassword, newPassword, ...(mfaCode.trim() ? { mfaCode: mfaCode.trim() } : {}) })
      await afterSensitiveChange(t('visitor.profil.securityPasswordChanged'))
    } catch (error: any) {
      handleSensitiveError(error, t('visitor.profil.securityFailed'))
    } finally {
      setSavingPassword(false)
    }
  }

  const submitEmail = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      toast.error(t('visitor.profil.securityEmailInvalid'))
      return
    }
    if (mfaRequired && !mfaCode.trim()) {
      toast.error(t('security.proof.mfaRequired'))
      return
    }
    setSavingEmail(true)
    try {
      await api.post('/api/auth/change-email', { currentPassword, email: newEmail.trim().toLowerCase(), ...(mfaCode.trim() ? { mfaCode: mfaCode.trim() } : {}) })
      await afterSensitiveChange(t('visitor.profil.securityEmailChanged'))
    } catch (error: any) {
      handleSensitiveError(error, t('visitor.profil.securityFailed'))
    } finally {
      setSavingEmail(false)
    }
  }

  const inputClass = 'w-full mt-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-primary-900/30 text-sm text-slate-800 dark:text-sable focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-shadow'

  // Comptes connectés via Google : pas de mot de passe local - la sécurité
  // (mot de passe, e-mail, 2FA) se gère dans le compte Google lui-même.
  if ((user as any)?.authProvider === 'google') {
    return (
      <Card className="rounded-lg p-5 sm:p-6">
        <CardHeading icon={<Lock className="w-4 h-4" />} title={t('visitor.profil.securityTitle')} />
        <MfaStatusBlock />
        <div className="mt-4 flex gap-3">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary-500" />
          <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">
            {t('visitor.profil.securityOauthNotice')}
          </p>
        </div>
        <a
          href="https://myaccount.google.com/security"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:text-sable dark:hover:bg-white/5"
        >
          {t('visitor.profil.securityOauthManage')}
        </a>
      </Card>
    )
  }

  return (
    <Card className="rounded-lg p-5 sm:p-6">
      <CardHeading icon={<Lock className="w-4 h-4" />} title={t('visitor.profil.securityTitle')} />
      <p className="mb-4 text-sm leading-6 text-slate-500 dark:text-slate-300">
        {t('visitor.profil.securityDesc')}
      </p>
      <MfaStatusBlock />
      {mfaRequired && (
        <div className="mt-3">
          <label htmlFor="sec-mfa-code" className="text-xs font-semibold text-slate-500 dark:text-slate-300">
            {t('security.proof.codeTotp')}
          </label>
          <input
            id="sec-mfa-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14))}
            placeholder="000000"
            className={inputClass}
          />
        </div>
      )}
      <form onSubmit={submitPassword} className="mt-4 space-y-3">
        <div>
          <label htmlFor="sec-current" className="text-xs font-semibold text-slate-500 dark:text-slate-300">
            {t('visitor.profil.securityCurrentPassword')}
          </label>
          <input id="sec-current" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required className={inputClass} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="sec-new" className="text-xs font-semibold text-slate-500 dark:text-slate-300">
              {t('visitor.profil.securityNewPassword')}
            </label>
            <input id="sec-new" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required className={inputClass} />
          </div>
          <div>
            <label htmlFor="sec-confirm" className="text-xs font-semibold text-slate-500 dark:text-slate-300">
              {t('visitor.profil.securityConfirmPassword')}
            </label>
            <input id="sec-confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required className={inputClass} />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword}
          className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary-500 px-4 text-sm font-semibold text-white transition hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {savingPassword ? t('visitor.profil.securityChanging') : t('visitor.profil.securityChangePassword')}
        </button>
      </form>
      <form onSubmit={submitEmail} className="mt-5 space-y-3 border-t border-slate-100 pt-5 dark:border-white/10">
        <div>
          <label htmlFor="sec-email" className="text-xs font-semibold text-slate-500 dark:text-slate-300">
            {t('visitor.profil.securityNewEmail')}
          </label>
          <input id="sec-email" type="email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required className={inputClass} />
        </div>
        <button
          type="submit"
          disabled={savingEmail || !currentPassword || !newEmail.trim()}
          className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:text-sable dark:hover:bg-white/5"
        >
          {savingEmail ? t('visitor.profil.securityChanging') : t('visitor.profil.securityChangeEmail')}
        </button>
      </form>
    </Card>
  )
}

export default function UserProfilePage({ role }: { role?: ProfileRole } = {}) {
  const { t, i18n } = useTranslation()
  const { user, updateUser } = useAuth()
  const { dark, toggleTheme } = useTheme()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const syncedRef = useRef(false)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [selectedReport, setSelectedReport] = useState<PatientReport | null>(null)
  const [reportsHistoryOpen, setReportsHistoryOpen] = useState(false)
  const isMedecin = profileRoleOf(user, role) === 'medecin'
  const isPersonnel = profileRoleOf(user, role) === 'personnel'
  const isPatient = !isMedecin && !isPersonnel
  const [dispo, setDispo] = useState<any[]>(() => Array.isArray(user?.disponibilites) ? user.disponibilites : [])
  const [staffAvis, setStaffAvis] = useState<any[]>([])
  const [staffConsultations, setStaffConsultations] = useState(0)
  const [staffMessages, setStaffMessages] = useState(0)
  const [staffStatsLoading, setStaffStatsLoading] = useState(isMedecin)
  const {
    data: reportsData,
    error: reportsError,
    isLoading: reportsLoading,
  } = useSWR<{ items: PatientReport[] }>(
    isPatient ? '/api/signalements-medecins/mine' : null,
    fetcher,
    { revalidateOnFocus: true },
  )
  const reports = reportsData?.items ?? []

  useEffect(() => {
    if (!isMedecin || !user?.id) return
    let alive = true
    const extract = (res: any) => {
      const raw = res?.data?.['hydra:member'] ?? res?.data?.member ?? res?.data
      return Array.isArray(raw) ? raw : []
    }
    Promise.allSettled([
      api.get(`/api/avis?medecin=${user.id}`),
      api.get('/api/consultations'),
      api.get('/api/messages/unread-count'),
    ]).then(([avisRes, consRes, msgRes]) => {
      if (!alive) return
      if (avisRes.status === 'fulfilled') setStaffAvis(extract(avisRes.value))
      if (consRes.status === 'fulfilled') setStaffConsultations(extract(consRes.value).length)
      if (msgRes.status === 'fulfilled') setStaffMessages(msgRes.value.data?.unreadCount ?? 0)
    }).finally(() => {
      if (alive) setStaffStatsLoading(false)
    })
    return () => {
      alive = false
    }
  }, [isMedecin, user?.id])

  const staffNote = staffAvis.length > 0
    ? (staffAvis.reduce((sum, a) => sum + (Number(a?.note) || 0), 0) / staffAvis.length).toFixed(1)
    : null

  const [form, setForm] = useState<any>(() => formFromUser(user))
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>('CM')

  useEffect(() => {
    const id = user?.id
    if (!id || syncedRef.current) return
    syncedRef.current = true
    api
      .get(`/api/users/${id}`)
      .then(({ data }) => {
        updateUser(data)
        setForm(formFromUser(data))
        if (Array.isArray(data?.disponibilites)) setDispo(data.disponibilites)
      })
      .catch(() => {})
  }, [user?.id, updateUser])

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f: any) => ({ ...f, [key]: e.target.value }))

  const handleSave = async () => {
    if (checkPhone(form.telephone, phoneCountry).state === 'invalid' && form.telephone.trim() !== '') {
      toast.error(t('visitor.profil.phoneFormatError'))
      return
    }
    if (isMedecin) {
      const invalidSlot = dispo.find((s: any) => !s?.debut || !s?.fin || s.debut >= s.fin)
      if (invalidSlot) {
        toast.error(t('medecin.profil.verifyScheduleError', { day: t(`medecin.dayFull.${invalidSlot.jour}`) }))
        return
      }
    }
    if (isMedecin || isPersonnel) {
      const socialKinds = [
        ['siteWeb', 'website'], ['linkedinUrl', 'linkedin'], ['facebookUrl', 'facebook'],
        ['instagramUrl', 'instagram'], ['xUrl', 'x'], ['tiktokUrl', 'tiktok'], ['youtubeUrl', 'youtube'],
      ] as const
      const invalidLink = socialKinds.find(([key, kind]) => (form as any)[key]?.trim() && checkUrl((form as any)[key], kind as any).state !== 'valid')
      if (invalidLink) {
        toast.error(t('visitor.fields.urlInvalid'))
        return
      }
    }
    setSaving(true)
    try {
      const payload: any = {
        prenom: form.prenom.trim() ? form.prenom.trim() : undefined,
        nom: form.nom.trim() ? form.nom.trim() : undefined,
        telephone: form.telephone.trim() ? form.telephone.trim() : null,
        quartier: form.quartier.trim() ? form.quartier.trim() : null,
      }
      Object.keys(payload).forEach((key) => payload[key] === undefined && delete payload[key])
      if (isPatient) {
        payload.groupeSanguin = form.groupeSanguin || null
        payload.allergies = form.allergies.map((a: string) => a.trim()).filter(Boolean)
        payload.contactsUrgence = form.contactsUrgence
          .map((c: any) => ({ nom: (c.nom || '').trim(), telephone: (c.telephone || '').trim(), lien: (c.lien || '').trim() }))
          .filter((c: any) => c.nom || c.telephone)
      } else if (isMedecin) {
        payload.specialite = form.specialite.trim() ? form.specialite.trim() : null
        payload.disponibilites = dispo
        for (const key of ['siteWeb', 'linkedinUrl', 'facebookUrl', 'instagramUrl', 'xUrl', 'tiktokUrl', 'youtubeUrl'] as const) {
          payload[key] = (form as any)[key]?.trim() ? (form as any)[key].trim() : null
        }
      } else {
        for (const key of ['siteWeb', 'linkedinUrl', 'facebookUrl', 'instagramUrl', 'xUrl', 'tiktokUrl', 'youtubeUrl'] as const) {
          payload[key] = (form as any)[key]?.trim() ? (form as any)[key].trim() : null
        }
      }
      Object.assign(payload, {
        region: form.region || null,
        regionCode: form.regionCode || null,
        departement: form.departement || null,
        departementCode: form.departementCode || null,
        arrondissement: form.arrondissement || null,
        arrondissementCode: form.arrondissementCode || null,
        latitude: form.latitude ?? null,
        longitude: form.longitude ?? null,
      })
      const { data } = await api.patch(`/api/users/${user.id}`, payload, { headers: { 'Content-Type': 'application/merge-patch+json' } })
      updateUser({ ...user, ...data })
      toast.success(t('visitor.profil.updateSuccess'))
      setEditing(false)
    } catch {
      toast.error(t('visitor.profil.updateFailed'))
    } finally {
      setSaving(false)
    }
  }

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error(t('visitor.profil.photoFormatError'))
      e.target.value = ''
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('visitor.profil.photoTooBig'))
      e.target.value = ''
      return
    }
    setUploading(true)
    const formData = new FormData()
    formData.append('file', file)
    try {
      const { data } = await api.post('/api/profile/photo', formData)
      updateUser({ ...user, photoProfil: data.photoProfil })
      toast.success(t('visitor.profil.photoSuccess'))
    } catch (error: any) {
      toast.error(
        apiErrorMessage(error, t('visitor.profil.photoFailed')),
      )
    } finally {
      setUploading(false)
      if (e.target) e.target.value = ''
    }
  }

  if (!user) return null
  const initials = `${user.prenom?.[0] || ''}${user.nom?.[0] || ''}`.toUpperCase()
  const visibleContacts = form.contactsUrgence.filter((c: any) => c.nom || c.telephone)

  const roleLabel = isMedecin ? t('visitor.profil.healthProfessional') : isPersonnel ? t('visitor.profil.personnelLabel') : t('visitor.profil.patient')
  const pageTitle = isMedecin ? t('visitor.profil.titleDoctor') : isPersonnel ? t('visitor.profil.titlePersonnel') : t('visitor.profil.titlePatient')
  const pageIntro = isMedecin || isPersonnel ? t('visitor.profil.introStaff') : t('visitor.profil.intro')
  const fonction = typeof user?.fonction === 'string' && user.fonction.trim() !== '' ? user.fonction : null
  const etablissementNom = typeof user?.etablissement?.nom === 'string' ? user.etablissement.nom : (typeof user?.etablissementNom === 'string' ? user.etablissementNom : null)
  const primaryLocation = isMedecin
    ? (form.specialite || t('visitor.profil.specialityNotProvided'))
    : isPersonnel
      ? (fonction || etablissementNom || t('visitor.profil.locationNotProvided'))
      : (form.quartier || t('visitor.profil.locationNotProvided'))
  const personnelTypeLabel = isPersonnel && user?.typePersonnel ? t(`visitor.profil.personnelTypes.${user.typePersonnel}`, { defaultValue: user.typePersonnel }) : null
  const publicProfileHref = isMedecin && user?.id ? `/medecins/${user.id}` : isPersonnel && user?.id ? `/personnel/${user.id}` : null
  const slotLabel = (d: unknown): string => {
    if (!Array.isArray(d)) return ''
    return (d as Array<Record<string, string> | null>)
      .map((c) => `${c?.jour || ''} ${c?.debut ? `${c.debut}-${c?.fin || ''}` : c?.fin || ''}`.trim())
      .filter(Boolean)
      .join(', ')
  }
  const medecinDispo = (typeof form.disponibilitesTexte === 'string' && form.disponibilitesTexte.trim() !== '' ? form.disponibilitesTexte : null)
    || slotLabel(dispo.length > 0 ? dispo : user?.disponibilites)
    || ''

  const profileChecks = isMedecin
    ? [isFilled(form.specialite), dispo.length > 0, isFilled(user?.numeroOrdre || ''), isFilled(form.telephone), Boolean(user?.photoProfil)]
    : isPersonnel
      ? [isFilled(form.telephone), Boolean(etablissementNom), Boolean(fonction), Boolean(user?.photoProfil)]
      : [isFilled(form.telephone), isFilled(form.quartier), isFilled(form.groupeSanguin), form.allergies.length > 0, visibleContacts.length > 0, Boolean(user?.photoProfil)]
  const completion = Math.round((profileChecks.filter(Boolean).length / profileChecks.length) * 100)

  return (
    <div className="min-h-[calc(100dvh-6rem)] bg-[#F7FAFC] dark:bg-primary-900">
      <Modal
        isOpen={Boolean(selectedReport)}
        onClose={() => setSelectedReport(null)}
        title={t('visitor.profil.reportDetailTitle')}
        size="lg"
      >
        {selectedReport && <PatientReportCard report={selectedReport} />}
      </Modal>

      <Modal
        isOpen={reportsHistoryOpen}
        onClose={() => setReportsHistoryOpen(false)}
        title={t('visitor.profil.reportsHistoryTitle')}
        size="lg"
      >
        <div className="max-h-[65dvh] divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200 dark:divide-white/10 dark:border-white/10">
          {reports.map((report) => (
            <PatientReportRow
              key={report.id}
              report={report}
              onOpen={() => {
                setReportsHistoryOpen(false)
                setSelectedReport(report)
              }}
            />
          ))}
        </div>
      </Modal>

      <div className="mx-auto w-full max-w-[1200px] py-6 sm:py-8 lg:py-10 px-4 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white sm:text-3xl">{pageTitle}</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-500 dark:text-slate-300">
              {pageIntro}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {editing && (
              <button
                onClick={() => setEditing(false)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition-colors hover:border-red-200 hover:text-red-600 dark:border-white/10 dark:bg-primary-800 dark:text-slate-200"
              >
                <X className="h-4 w-4" /> {t('visitor.profil.cancel')}
              </button>
            )}
            <button
              onClick={() => editing ? handleSave() : setEditing(true)}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-primary-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-600 disabled:opacity-60"
            >
              {editing ? <><Save className="h-4 w-4" /> {saving ? t('visitor.profil.saving') : t('visitor.profil.save')}</> : <><Edit3 className="h-4 w-4" /> {t('visitor.profil.editProfile')}</>}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,0.75fr)]">
          <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-white/10 dark:bg-primary-800/80">
            <div className="relative h-24 sm:h-28 bg-gradient-to-br from-[#0F2C52] via-[#163C57] to-[#0E5B4C]">
              <div aria-hidden="true" className="absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(circle at 15% 50%, #34d399 0, transparent 45%), radial-gradient(circle at 85% 15%, #38bdf8 0, transparent 45%)' }} />
            </div>
            <div className="px-5 pb-5 sm:px-6 sm:pb-6">
              <div className="-mt-12 flex items-end justify-between gap-4 sm:-mt-14">
                <div className="relative shrink-0">
                  <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-[2rem] bg-primary-500 text-3xl font-semibold text-white ring-4 ring-white dark:ring-primary-800 sm:h-32 sm:w-32">
                    {user.photoProfil ? (
                      <img src={resolveImgPath(user.photoProfil)} alt="" className="h-full w-full object-cover" onError={(e) => { const img = e.target as HTMLImageElement; img.style.display = 'none'; const fb = img.nextSibling as HTMLElement | null; if (fb) fb.style.display = 'flex' }} />
                    ) : null}
                    <span style={user.photoProfil ? { display: 'none' } : undefined} className="flex h-full w-full items-center justify-center">{initials}</span>
                  </div>
                  <button
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="absolute -bottom-2 -right-2 flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-950 text-white ring-4 ring-white transition-colors hover:bg-primary-600 disabled:opacity-60 dark:ring-primary-800"
                    title={t('visitor.profil.changePhoto')}
                    aria-label={t('visitor.profil.changePhoto')}
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handleUpload} />
                </div>
              </div>
              <div className="mt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-mint-100 bg-mint-50 px-3 py-1 text-xs font-semibold text-primary-600 dark:border-primary-500/20 dark:bg-primary-500/10 dark:text-mint-200">
                    <BadgeCheck className="h-3.5 w-3.5" /> {roleLabel}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
                    <Lock className="h-3.5 w-3.5" /> {t('visitor.profil.protectedData')}
                  </span>
                </div>
                <h2 className="mt-3 break-words font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white sm:text-3xl">{user.prenom} {user.nom}</h2>
                <p className="mt-1 break-all text-sm font-medium text-slate-500 dark:text-slate-300">{user.email}</p>
                {user.createdAt && (
                  <p className="mt-1.5 text-xs font-medium text-slate-400">
                    {t('visitor.profil.memberSince', { date: new Intl.DateTimeFormat(i18n.language.startsWith('fr') ? 'fr-FR' : 'en-GB', { month: 'long', year: 'numeric' }).format(new Date(user.createdAt)) })}
                  </p>
                )}
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-primary-900/40">
                    <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.mainContact')}</p>
                    <p className="mt-1 truncate text-sm font-semibold text-slate-800 dark:text-sable">{form.telephone || t('visitor.profil.phoneNotProvided')}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-primary-900/40">
                    <p className="text-[11px] font-semibold text-slate-400">{isMedecin ? t('visitor.profil.speciality') : t('visitor.profil.neighborhood')}</p>
                    <p className="mt-1 truncate text-sm font-semibold text-slate-800 dark:text-sable">{primaryLocation}</p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <aside className="rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/10 dark:bg-primary-800/80 sm:p-6">
            <div className="flex items-center gap-5">
              {(() => {
                const radius = 34
                const circumference = 2 * Math.PI * radius
                const offset = circumference * (1 - completion / 100)
                return (
                  <div className="relative h-[88px] w-[88px] shrink-0" role="img" aria-label={`${t('visitor.profil.completion')} : ${completion}%`}>
                    <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90">
                      <circle cx="44" cy="44" r={radius} fill="none" strokeWidth="9" className="stroke-slate-100 dark:stroke-white/10" />
                      <circle cx="44" cy="44" r={radius} fill="none" strokeWidth="9" strokeLinecap="round" stroke="url(#completionGradient)" strokeDasharray={circumference} strokeDashoffset={offset} style={{ transition: 'stroke-dashoffset 1.1s cubic-bezier(0.22, 1, 0.36, 1)' }} />
                      <defs>
                        <linearGradient id="completionGradient" x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#14b8a6" />
                          <stop offset="100%" stopColor="#0e7490" />
                        </linearGradient>
                      </defs>
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">{completion}</span>
                      <span className="text-[10px] font-semibold text-slate-400">%</span>
                    </div>
                  </div>
                )
              })()}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-300">{isPatient ? t('visitor.profil.medicalRecord') : t('visitor.profil.profileLabel')}</p>
                <h2 className="mt-1.5 font-display text-lg font-semibold leading-snug text-slate-950 dark:text-white">{t('visitor.profil.completion')}</h2>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
              {isPatient ? (
                <>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-white/10 dark:bg-primary-900/40">
                    <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.group')}</p>
                    <p className="mt-1 font-semibold text-slate-900 dark:text-white">{form.groupeSanguin || '-'}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-white/10 dark:bg-primary-900/40">
                    <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.allergies')}</p>
                    <p className="mt-1 font-semibold text-slate-900 dark:text-white">{form.allergies.length}</p>
                  </div>
                </>
              ) : isMedecin ? (
                <>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-white/10 dark:bg-primary-900/40">
                    <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.speciality')}</p>
                    <p className="mt-1 truncate font-semibold text-slate-900 dark:text-white">{form.specialite || '-'}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-white/10 dark:bg-primary-900/40">
                    <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.availability')}</p>
                    <p className="mt-1 font-semibold text-slate-900 dark:text-white">{dispo.length} {dispo.length === 1 ? t('visitor.profil.dayCount', { count: 1 }) : t('visitor.profil.daysCount', { count: dispo.length })}</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-white/10 dark:bg-primary-900/40">
                    <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.postTypeShort')}</p>
                    <p className="mt-1 truncate font-semibold text-slate-900 dark:text-white">{personnelTypeLabel || '-'}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-white/10 dark:bg-primary-900/40">
                    <p className="text-[11px] font-semibold text-slate-400">{t('visitor.profil.establishment')}</p>
                    <p className="mt-1 truncate font-semibold text-slate-900 dark:text-white">{etablissementNom ? '✓' : '-'}</p>
                  </div>
                </>
              )}
            </div>
            <p className="mt-5 text-sm leading-6 text-slate-500 dark:text-slate-300">
              {isPatient ? t('visitor.profil.completionHint') : t('visitor.profil.completionHintStaff')}
            </p>
          </aside>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <main className="space-y-5">
<Card className="rounded-lg p-5 sm:p-6">
                  <CardHeading icon={<Phone className="w-4 h-4" />} title={t('visitor.profil.identity')} />
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <FieldRow
                      icon={<UserRound className="w-4 h-4" />}
                      label={t('visitor.profil.firstName')}
                      value={form.prenom}
                      placeholder={t('visitor.profil.firstName')}
                      emptyLabel={t('visitor.profil.addFirstName')}
                      editing={editing}
                      onChange={set('prenom')}
                      onRequestEdit={() => setEditing(true)}
                    />
                    <FieldRow
                      icon={<UserRound className="w-4 h-4" />}
                      label={t('visitor.profil.lastName')}
                      value={form.nom}
                      placeholder={t('visitor.profil.lastName')}
                      emptyLabel={t('visitor.profil.addLastName')}
                      editing={editing}
                      onChange={set('nom')}
                      onRequestEdit={() => setEditing(true)}
                    />
                    <FieldRow
                      icon={<Phone className="w-4 h-4" />}
                      label={t('visitor.profil.phone')}
                      value={form.telephone}
                      placeholder={t('visitor.profil.phoneExample', { example: PHONE_EXAMPLE })}
                      emptyLabel={t('visitor.profil.addPhone')}
                      editing={editing}
                      onValueChange={(telephone) => setForm((f: any) => ({ ...f, telephone }))}
                      onRequestEdit={() => setEditing(true)}
                      hint={t('visitor.profil.phoneExpected', { example: phoneExample(phoneCountry, true) })}
                      phoneCountry={phoneCountry}
                      onPhoneCountryChange={setPhoneCountry}
                    />
                    <FieldRow
                      icon={<MapPin className="w-4 h-4" />}
                      label={t('visitor.profil.neighborhood')}
                      value={form.quartier}
                      placeholder={t('visitor.profil.neighborhoodExample')}
                      emptyLabel={t('visitor.profil.addNeighborhood')}
                      editing={editing}
                      onChange={set('quartier')}
                      onRequestEdit={() => setEditing(true)}
                    />
                  </div>
                  <CameroonGeographyFields
                    compact
                    value={{
                      region: form.region,
                      regionCode: form.regionCode,
                      departement: form.departement,
                      departementCode: form.departementCode,
                      arrondissement: form.arrondissement,
                      arrondissementCode: form.arrondissementCode,
                      latitude: form.latitude,
                      longitude: form.longitude,
                    } as GeographyValue}
                    onChange={(next) => setForm((current: any) => ({ ...current, ...next }))}
                    inputClass="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-sm dark:border-white/10 dark:bg-primary-900/40"
                  />
                </Card>
            {isPatient ? (
              <>
<div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <Card className="rounded-lg p-5 sm:p-6">
                    <CardHeading icon={<Droplet className="w-4 h-4" />} title={t('visitor.profil.bloodGroup')} />
                    {editing ? (
                      <select
                        value={form.groupeSanguin || ''}
                        onChange={set('groupeSanguin')}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm text-slate-800 transition-shadow focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-primary-900/40 dark:text-sable"
                      >
                        <option value="">{t('visitor.profil.notSpecified')}</option>
                        {GROUPES_SANGUINS.map((g) => <option key={g} value={g}>{g}</option>)}
                      </select>
                    ) : form.groupeSanguin ? (
                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-100 bg-red-50 px-4 py-4 dark:border-red-500/20 dark:bg-red-500/10">
                        <span className="text-sm font-semibold text-slate-500 dark:text-slate-300">{t('visitor.profil.groupProvided')}</span>
                        <span className="inline-flex items-center gap-2 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white">
                          <Droplet className="h-4 w-4" /> {form.groupeSanguin}
                        </span>
                      </div>
                    ) : (
                      <button onClick={() => setEditing(true)} className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700 transition-colors hover:bg-amber-100">
                        <Plus className="h-4 w-4" /> {t('visitor.profil.fillBloodGroup')}
                      </button>
                    )}
                  </Card>

                  <Card className="rounded-lg p-5 sm:p-6">
                    <CardHeading icon={<HeartPulse className="w-4 h-4" />} title={t('visitor.profil.allergies')} />
                    {editing ? (
                      <TagEditor tags={form.allergies} onChange={(next) => setForm((f: any) => ({ ...f, allergies: next }))} placeholder={t('visitor.profil.allergyExample')} />
                    ) : form.allergies.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {form.allergies.map((a: string, i: number) => (
                          <span key={i} className="inline-flex items-center gap-1.5 rounded-full border border-red-100 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-600 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                            <AlertTriangle className="h-3.5 w-3.5" /> {a}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4 shrink-0" /> {t('visitor.profil.noAllergy')}
                      </div>
                    )}
                  </Card>
                </div>

                <Card className="rounded-lg p-5 sm:p-6">
                  <CardHeading icon={<Siren className="w-4 h-4" />} title={t('visitor.profil.emergencyContacts')} />
                  {editing ? (
                    <ContactsEditor contacts={form.contactsUrgence} onChange={(next) => setForm((f: any) => ({ ...f, contactsUrgence: next }))} />
                  ) : visibleContacts.length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {visibleContacts.map((c: any, i: number) => (
                        <div key={i} className="flex items-center gap-3 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 dark:border-red-500/20 dark:bg-red-500/10">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-600 text-white">
                            <Phone className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{c.nom || t('visitor.profil.contact')}</p>
                            <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-300">{c.telephone}{c.lien ? ` · ${c.lien}` : ''}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <button onClick={() => setEditing(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-red-200 px-4 py-4 text-sm font-semibold text-red-500 transition-colors hover:border-red-300 hover:bg-red-50 dark:border-red-500/20 dark:hover:bg-red-500/10">
                      <Plus className="h-4 w-4" /> {t('visitor.profil.addEmergencyContact')}
                    </button>
                  )}
                </Card>

                <Card className="rounded-lg p-0 overflow-hidden">
                  <div className="flex flex-col gap-2 border-b border-slate-100 p-5 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <CardHeading
                      icon={<Flag className="h-4 w-4" />}
                      title={t('visitor.profil.myReports')}
                     
                    />
                    {!reportsLoading && !reportsError && (
                      <span className="w-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-200">
                        {t('visitor.profil.reportsCount', { count: reports.length })}
                      </span>
                    )}
                  </div>

                  {reportsLoading ? (
                    <LoadingSpinner label={t('visitor.profil.loadingReports')} />
                  ) : reportsError ? (
                    <div className="p-6">
                      <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        {t('visitor.profil.reportsError')}
                      </div>
                    </div>
                  ) : reports.length === 0 ? (
                    <EmptyState
                      icon={Flag}
                      title={t('visitor.profil.noReportsTitle')}
                      description={t('visitor.profil.noReportsDesc')}
                    />
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-white/10">
                      {reports.slice(0, 3).map((report) => (
                        <PatientReportRow
                          key={report.id}
                          report={report}
                          onOpen={() => setSelectedReport(report)}
                        />
                      ))}
                      {reports.length > 3 && (
                        <div className="p-4 sm:px-5">
                          <button
                            type="button"
                            onClick={() => setReportsHistoryOpen(true)}
                            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-mint-200 hover:bg-mint-50 hover:text-primary-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:border-primary-500/30 dark:hover:bg-primary-500/10"
                          >
                            {t('visitor.profil.viewReports', { count: reports.length })}
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              </>
            ) : isMedecin ? (
              <>
                <Card className="p-5 sm:p-6">
                  <CardHeading icon={<Stethoscope className="h-4 w-4" />} title={t('visitor.profil.practice')} />
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <FieldRow icon={<Stethoscope className="h-4 w-4" />} label={t('visitor.profil.speciality')} value={form.specialite} placeholder={t('visitor.profil.specialityExample')} emptyLabel={t('visitor.profil.addSpeciality')} editing={editing} onChange={set('specialite')} onRequestEdit={() => setEditing(true)} />
                    <FieldRow icon={<BadgeCheck className="h-4 w-4" />} label={t('visitor.profil.orderNumber')} value={user.numeroOrdre || ''} emptyLabel={t('visitor.profil.notProvided')} editing={false} onRequestEdit={() => setEditing(true)} />
                  </div>
                </Card>

                <Card className="p-5 sm:p-6">
                  <CardHeading icon={<CalendarClock className="h-4 w-4" />} title={t('visitor.profil.availability')} />
                  <p className="mb-4 text-sm leading-6 text-slate-500 dark:text-slate-300">{t('medecin.profil.weeklyAvailability')}</p>
                  <div className="flex flex-wrap gap-2">
                    {DAYS.map((dayKey) => {
                      const active = dispo.some((s: any) => s?.jour === dayKey)
                      return (
                        <button
                          key={dayKey}
                          type="button"
                          onClick={() => {
                            setDispo((current: any[]) => {
                              if (current.some((s: any) => s?.jour === dayKey)) return current.filter((s: any) => s?.jour !== dayKey)
                              return [...current, { jour: dayKey, debut: '08:00', fin: '17:00' }]
                            })
                          }}
                          className={`h-10 rounded-xl px-3 text-xs font-semibold transition ${active ? 'bg-primary-500 text-white hover:bg-primary-600' : 'border border-slate-200 text-slate-600 hover:border-primary-300 hover:text-primary-600 dark:border-white/10 dark:text-slate-300 dark:hover:border-primary-500/40'}`}
                          aria-pressed={active}
                        >
                          {t(`medecin.dayShort.${dayKey}`)}
                        </button>
                      )
                    })}
                  </div>
                  {dispo.length > 0 && (
                    <ul className="mt-4 space-y-2">
                      {DAYS.filter((d) => dispo.some((s: any) => s?.jour === d)).map((d) => {
                        const slot = dispo.find((s: any) => s?.jour === d)
                        return (
                          <li key={d} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 dark:border-white/10 dark:bg-primary-900/30">
                            <span className="w-20 text-sm font-semibold capitalize text-slate-600 dark:text-sable">{t(`medecin.dayFull.${d}`)}</span>
                            <input type="time" aria-label={t('medecin.profil.fromHour', { day: t(`medecin.dayFull.${d}`) })} value={slot?.debut ?? '08:00'} onChange={(e) => setDispo((current: any[]) => current.map((s: any) => (s?.jour === d ? { ...s, debut: e.target.value } : s)))} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-primary-900 dark:text-sable" />
                            <span className="text-xs text-slate-400">{t('medecin.profil.to')}</span>
                            <input type="time" aria-label={t('medecin.profil.toHour', { day: t(`medecin.dayFull.${d}`) })} value={slot?.fin ?? '17:00'} onChange={(e) => setDispo((current: any[]) => current.map((s: any) => (s?.jour === d ? { ...s, fin: e.target.value } : s)))} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-primary-900 dark:text-sable" />
                            <button type="button" onClick={() => setDispo((current: any[]) => current.filter((s: any) => s?.jour !== d))} aria-label={t('medecin.profil.removeSlot', { day: t(`medecin.dayFull.${d}`) })} className="ml-auto rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"><X className="h-4 w-4" /></button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </Card>

                <Card className="p-5 sm:p-6">
                  <CardHeading icon={<Globe className="h-4 w-4" />} title={t('personnel.parametres.liensPublics')} />
                  <p className="mb-4 text-sm leading-6 text-slate-500 dark:text-slate-300">{t('personnel.parametres.liensPublicsAide')}</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {(['siteWeb', 'linkedinUrl', 'facebookUrl', 'instagramUrl', 'xUrl', 'tiktokUrl', 'youtubeUrl'] as const).map((key) => {
                      const kind = key === 'siteWeb' ? 'website' : key.replace('Url', '') as 'linkedin' | 'facebook' | 'instagram' | 'x' | 'tiktok' | 'youtube'
                      return (
                        <UrlField
                          key={key}
                          kind={kind}
                          label={t(`personnel.parametres.lien_${key}`)}
                          value={(form as any)[key]}
                          onChange={(next) => setForm((current: any) => ({ ...current, [key]: next }))}
                          inputClass="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-primary-900/40 dark:text-sable"
                        />
                      )
                    })}
                  </div>
                </Card>
              </>
            ) : (
              <>
                <Card className="p-5 sm:p-6">
                  <CardHeading icon={<Stethoscope className="h-4 w-4" />} title={t('visitor.profil.positionTitle')} />
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3 dark:border-white/10 dark:bg-primary-900/30">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t('visitor.profil.postType')}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-sable">{personnelTypeLabel || t('visitor.profil.notProvided')}</p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3 dark:border-white/10 dark:bg-primary-900/30">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t('visitor.profil.functionNumber')}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-sable">{fonction || t('visitor.profil.notProvided')}</p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3 sm:col-span-2 dark:border-white/10 dark:bg-primary-900/30">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{t('visitor.profil.establishment')}</p>
                      <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-sable">{etablissementNom || t('visitor.profil.notProvided')}</p>
                      {user?.statutValidation && (
                        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          {t(`visitor.profil.personnelValidation.${user.statutValidation}`, { defaultValue: user.statutValidation })}
                        </p>
                      )}
                      <p className="mt-2 text-[11px] leading-4 text-slate-400 dark:text-slate-400">{t('visitor.profil.positionManagedByEstablishment')}</p>
                    </div>
                  </div>
                </Card>

                <Card className="p-5 sm:p-6">
                  <CardHeading icon={<Globe className="h-4 w-4" />} title={t('personnel.parametres.liensPublics')} />
                  <p className="mb-4 text-sm leading-6 text-slate-500 dark:text-slate-300">{t('personnel.parametres.liensPublicsAide')}</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {(['siteWeb', 'linkedinUrl', 'facebookUrl', 'instagramUrl', 'xUrl', 'tiktokUrl', 'youtubeUrl'] as const).map((key) => {
                      const kind = key === 'siteWeb' ? 'website' : key.replace('Url', '') as 'linkedin' | 'facebook' | 'instagram' | 'x' | 'tiktok' | 'youtube'
                      return (
                        <UrlField
                          key={key}
                          kind={kind}
                          label={t(`personnel.parametres.lien_${key}`)}
                          value={(form as any)[key]}
                          onChange={(next) => setForm((current: any) => ({ ...current, [key]: next }))}
                          inputClass="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-primary-900/40 dark:text-sable"
                        />
                      )
                    })}
                  </div>
                </Card>
              </>
            )}
          </main>

          <aside className="space-y-5 lg:sticky lg:top-28 lg:self-start">
            <Card className="rounded-lg p-5 sm:p-6">
              <CardHeading
                icon={dark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                title={t('visitor.profil.appearance')}
              />
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 dark:text-sable">{t('visitor.profil.darkTheme')}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-300">
                    {t('visitor.profil.darkThemeDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={dark}
                  aria-label={dark ? t('visitor.profil.disableDarkTheme') : t('visitor.profil.enableDarkTheme')}
                  onClick={toggleTheme}
                  className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors ${
                    dark
                      ? 'border-primary-400 bg-primary-500'
                      : 'border-slate-300 bg-slate-200'
                  }`}
                >
                  <span
                    className={`absolute left-0.5 top-0.5 flex h-[24px] w-[24px] items-center justify-center rounded-full bg-white text-slate-500 transition-transform ${
                      dark ? 'translate-x-[22px]' : 'translate-x-0.5'
                    }`}
                  >
                    {dark ? <Moon className="h-3 w-3" /> : <Sun className="h-3 w-3" />}
                  </span>
                </button>
              </div>
            </Card>

            <Card className="rounded-lg p-5 sm:p-6">
              <CardHeading icon={<Lock className="w-4 h-4" />} title={t('visitor.profil.privacy')} />
              <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                <div className="flex gap-3">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary-500" />
                  <p>{t('visitor.profil.privacyData')}</p>
                </div>
                <div className="flex gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <p>{t('visitor.profil.privacyFields')}</p>
                </div>
              </div>
            </Card>

            <AccountSecurityCard />

            {(isMedecin || isPersonnel) && publicProfileHref && (
              <Card className="rounded-lg p-5 sm:p-6">
                <CardHeading icon={<Globe className="h-4 w-4" />} title={t('visitor.profil.publicProfile')} />
                {isMedecin && (
                  <>
                    {staffStatsLoading ? (
                      <LoadingSpinner label={t('visitor.profil.loadingStats')} />
                    ) : (
                      <>
                        <div className="flex items-center gap-1" aria-label={staffNote ? `${staffNote}/5` : t('medecin.profil.noReviews')}>
                          {[1, 2, 3, 4, 5].map((i) => (
                            <Star
                              key={i}
                              className={`h-5 w-5 ${staffNote && i <= Math.round(Number(staffNote)) ? 'fill-amber-400 text-amber-400' : 'text-slate-200 dark:text-slate-700'}`}
                              aria-hidden="true"
                            />
                          ))}
                          <span className="ml-2 text-sm font-semibold text-slate-700 dark:text-sable">
                            {staffNote ? `${staffNote}/5 · ${t('medecin.profil.reviewsCount', { count: staffAvis.length })}` : t('medecin.profil.noReviews')}
                          </span>
                        </div>
                        <div className="mt-4 grid grid-cols-2 gap-3">
                          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-white/10 dark:bg-primary-900/40">
                            <p className="text-[11px] font-semibold text-slate-400">{t('medecin.profil.consultations')}</p>
                            <p className="mt-1 font-semibold tabular-nums text-slate-900 dark:text-white">{staffConsultations}</p>
                          </div>
                          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3 dark:border-white/10 dark:bg-primary-900/40">
                            <p className="text-[11px] font-semibold text-slate-400">{t('medecin.profil.messages')}</p>
                            <p className="mt-1 font-semibold tabular-nums text-slate-900 dark:text-white">{staffMessages}</p>
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}
                <a
                  href={publicProfileHref}
                  className="mt-4 inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary-700 underline-offset-4 transition hover:text-primary-600 hover:underline dark:text-mint-300"
                >
                  {t('visitor.profil.viewPublicProfile')}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </Card>
            )}

            {isPatient && (
              <Card className="rounded-lg p-5 sm:p-6">
                <CardHeading icon={<Info className="h-4 w-4" />} title={t('visitor.profil.tip')} />
                <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">
                  {t('visitor.profil.tipText')}
                </p>
              </Card>
            )}
          </aside>
        </div>
      </div>
    </div>
  )
}
