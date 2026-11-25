'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, HeartPulse, Loader2, Search, Trash2, UserRound } from 'lucide-react'
import api from '../../api/axios'
import { extractArray } from '../../lib/api'
import { phoneExample, type CountryCode } from '../../lib/phone'
import PhoneField from './PhoneField'

export type EmergencyContact = {
  userId?: string | null
  nom: string
  telephone: string
  lien: string
}

type FoundUser = {
  id: string
  nom?: string | null
  prenom?: string | null
  photoProfil?: string | null
  discriminatorType?: string
}

const RELATIONS = ['Père', 'Mère', 'Frère', 'Sœur', 'Conjoint', 'Enfant', 'Ami', 'Collègue', 'Voisin']

export default function EmergencyContactsEditor({
  contacts,
  onChange,
  phoneCountry,
  onPhoneCountryChange,
}: {
  contacts: EmergencyContact[]
  onChange: (next: EmergencyContact[]) => void
  phoneCountry: CountryCode
  onPhoneCountryChange: (country: CountryCode) => void
}) {
  const { t } = useTranslation()
  const [queries, setQueries] = useState<Record<number, string>>({})
  const [results, setResults] = useState<Record<number, FoundUser[]>>({})
  const [searching, setSearching] = useState<number | null>(null)
  const [activeRow, setActiveRow] = useState<number | null>(null)
  const boxes = useRef<Record<number, HTMLDivElement | null>>({})
  const example = phoneExample(phoneCountry)

  useEffect(() => {
    if (activeRow === null) return
    const query = (queries[activeRow] ?? '').trim()
    if (query.length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setResults((current) => ({ ...current, [activeRow]: [] }))
      return
    }
    let cancelled = false
    setSearching(activeRow)
    const timer = window.setTimeout(() => {
      api.get('/api/users/search', { params: { nom: query, itemsPerPage: 8 } })
        .then(({ data }) => {
          if (!cancelled) {
            const rows = extractArray(data) as FoundUser[]
            setResults((current) => ({ ...current, [activeRow]: rows }))
          }
        })
        .catch(() => { if (!cancelled) setResults((current) => ({ ...current, [activeRow]: [] })) })
        .finally(() => { if (!cancelled) setSearching(null) })
    }, 220)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [activeRow, queries])

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (activeRow === null) return
      if (!boxes.current[activeRow]?.contains(event.target as Node)) setActiveRow(null)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveRow(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [activeRow])

  const update = (index: number, patch: Partial<EmergencyContact>) => {
    onChange(contacts.map((contact, i) => (i === index ? { ...contact, ...patch } : contact)))
  }

  const pick = (index: number, user: FoundUser) => {
    update(index, {
      userId: user.id,
      nom: `${user.prenom ?? ''} ${user.nom ?? ''}`.replace(/\s+/g, ' ').trim(),
    })
    setQueries((current) => ({ ...current, [index]: '' }))
    setActiveRow(null)
  }

  const labelClass = 'mb-1.5 block text-[12px] font-semibold text-slate-600 dark:text-slate-300'
  const fieldClass = 'h-11 w-full rounded-[4px] border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-mint-600 focus:ring-2 focus:ring-mint-500/15 dark:border-white/10 dark:bg-white/5 dark:text-white'

  return (
    <div className="space-y-4">
      {contacts.map((contact, index) => {
        const searchId = `contact-search-${index}`
        const nameId = `contact-name-${index}`
        const phoneId = `contact-phone-${index}`
        const linkId = `contact-link-${index}`
        return (
          <div key={index} className="rounded-[4px] border border-slate-200 bg-sable/40 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-200/80 pb-3 dark:border-white/10">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[3px] bg-primary-50 text-[11px] font-bold tabular-nums text-[#0F2C52] dark:bg-white/10 dark:text-white">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t('visitor.profil.emergencyContacts')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChange(contacts.filter((_, i) => i !== index))}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-[3px] px-2.5 text-xs font-semibold text-urgence-600 transition hover:bg-urgence-50 dark:hover:bg-urgence-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />{t('visitor.profil.remove')}
              </button>
            </div>

            <div ref={(node) => { boxes.current[index] = node }} className="relative">
              <label htmlFor={searchId} className={labelClass}>{t('visitor.profil.contactSearch')}</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  id={searchId}
                  value={queries[index] ?? ''}
                  onChange={(event) => {
                    setQueries((current) => ({ ...current, [index]: event.target.value }))
                    setActiveRow(index)
                  }}
                  onFocus={() => setActiveRow(index)}
                  placeholder={t('visitor.profil.contactSearch')}
                  className={`${fieldClass} pl-9`}
                />
                {searching === index && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" aria-hidden="true" />}
              </div>
              {activeRow === index && (queries[index] ?? '').trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-full z-[55] mt-2 max-h-56 overflow-y-auto rounded-[4px] border border-slate-200 bg-white p-1 shadow-lg dark:border-white/10 dark:bg-[#0B1A33]">
                  {(results[index] ?? []).map((user) => (
                    <button key={user.id} type="button" onClick={() => pick(index, user)}
                      className="flex w-full items-center gap-3 rounded-[3px] px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[3px] bg-[#0F2C52] text-[10px] font-semibold text-white">
                        {`${user.prenom?.[0] ?? ''}${user.nom?.[0] ?? ''}`.toUpperCase() || '?'}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{user.prenom} {user.nom}</span>
                      <span className="shrink-0 text-[10px] text-slate-400">{user.discriminatorType || t('visitor.profil.contactFromPlatform')}</span>
                      <Check className="h-3.5 w-3.5 shrink-0 text-mint-600" aria-hidden="true" />
                    </button>
                  ))}
                  {(results[index] ?? []).length === 0 && searching !== index && (
                    <p className="px-3 py-2 text-xs text-slate-500">{t('visitor.profil.contactEmpty')}</p>
                  )}
                </div>
              )}
              {contact.userId && (
                <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-mint-700 dark:text-mint-300">
                  <HeartPulse className="h-3 w-3" />{t('visitor.profil.contactFromPlatform')}
                </p>
              )}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,0.8fr)]">
              <div className="min-w-0">
                <label htmlFor={nameId} className={labelClass}>{t('visitor.profil.contactName')}</label>
                <input
                  id={nameId}
                  value={contact.nom}
                  onChange={(event) => update(index, { nom: event.target.value, userId: null })}
                  placeholder={t('visitor.profil.contactName')}
                  className={fieldClass}
                />
              </div>
              <div className="min-w-0">
                <PhoneField
                  id={phoneId}
                  label={t('visitor.profil.contactPhone', { example })}
                  value={contact.telephone}
                  onChange={(value) => update(index, { telephone: value })}
                  country={phoneCountry}
                  onCountryChange={onPhoneCountryChange}
                />
              </div>
              <div className="min-w-0">
                <label htmlFor={linkId} className={labelClass}>{t('visitor.profil.contactLink')}</label>
                <select id={linkId} value={contact.lien} onChange={(event) => update(index, { lien: event.target.value })} className={fieldClass} aria-label={t('visitor.profil.contactLink')}>
                  <option value="">{t('visitor.profil.contactLink')}</option>
                  {RELATIONS.map((relation) => <option key={relation} value={relation}>{relation}</option>)}
                  <option value="Autre">{t('visitor.profil.contactRelationOther')}</option>
                </select>
              </div>
            </div>
          </div>
        )
      })}

      <button
        type="button"
        onClick={() => onChange([...contacts, { userId: null, nom: '', telephone: '', lien: '' }])}
        className="inline-flex min-h-11 items-center gap-2 rounded-[3px] border border-primary-200 px-4 text-xs font-semibold text-[#0F2C52] transition hover:bg-primary-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5"
      >
        <UserRound className="h-4 w-4" />{t('visitor.profil.addEmergencyContact')}
      </button>
    </div>
  )
}
