'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BadgeCheck, Check, CheckCircle2, ChevronLeft, Loader2, MapPin, Search, SlidersHorizontal, X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import { extractArray } from '../../lib/api'
import { useCatalogue } from '../../hooks/useCatalogue'
import { useToast } from '../ui/Toast'
import VerifiedMark from '../ui/VerifiedMark'

type Facility = {
  id: number
  nom: string
  ville?: string | null
  region?: string | null
  type?: string | null
  adresse?: string | null
  statut?: string | null
  verificationStatut?: string | null
}

type Mode = 'listed' | 'unlisted'
type Step = 'choose' | 'details' | 'done'

const DEBOUNCE_MS = 220
const MIN_QUERY = 2
const RESULTS_LIMIT = 12

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Découpe le texte pour mettre en évidence les caractères saisis. */
function Highlight({ text, query }: { text: string; query: string }) {
  const needle = normalize(query.trim())
  if (needle.length < MIN_QUERY) return <>{text}</>
  const haystack = normalize(text)
  const first = haystack.indexOf(needle)
  if (first === -1) return <>{text}</>
  const last = haystack.lastIndexOf(needle)
  const end = last + needle.length
  return (
    <>
      {text.slice(0, first)}
      <mark className="rounded-sm bg-mint-100 px-0.5 text-[#0F6B52] dark:bg-mint-400/20 dark:text-mint-300">
        {text.slice(first, first + needle.length)}
      </mark>
      {text.slice(first + needle.length, last)}
      {last > first && (
        <mark className="rounded-sm bg-mint-100 px-0.5 text-[#0F6B52] dark:bg-mint-400/20 dark:text-mint-300">
          {text.slice(last, end)}
        </mark>
      )}
      {text.slice(end)}
    </>
  )
}

export default function FacilityJoinDialog({
  open,
  onClose,
  onJoined,
}: {
  open: boolean
  onClose: () => void
  onJoined: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const { catalogue, groups, typeLabel } = useCatalogue()

  const [mode, setMode] = useState<Mode>('listed')
  const [step, setStep] = useState<Step>('choose')
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [city, setCity] = useState('')
  const [region, setRegion] = useState('')
  const [type, setType] = useState('')
  const [verification, setVerification] = useState<'all' | 'verified' | 'pending'>('all')
  const [results, setResults] = useState<Facility[]>([])
  const [searching, setSearching] = useState(false)
  const [filter, setFilter] = useState<'all' | 'public' | 'private'>('all')
  const [highlight, setHighlight] = useState(-1)
  const [selected, setSelected] = useState<Facility | null>(null)
  const [fonction, setFonction] = useState('')
  const [teleconsultation, setTeleconsultation] = useState(false)
  const [sending, setSending] = useState(false)
  const [success, setSuccess] = useState<string>('')
  const [form, setForm] = useState({
    nom: '', ville: '', region: '', type: 'CENTRE_DE_SANTE', adresse: '', telephone: '', email: '', fonction: '', motif: '',
  })

  const reset = useCallback(() => {
    setMode('listed'); setStep('choose'); setQuery(''); setDebounced(''); setCity(''); setRegion(''); setType('')
    setVerification('all'); setResults([]); setFilter('all'); setHighlight(-1); setSelected(null)
    setFonction(''); setTeleconsultation(false); setSuccess('')
    setForm({ nom: '', ville: '', region: '', type: 'CENTRE_DE_SANTE', adresse: '', telephone: '', email: '', fonction: '', motif: '' })
  }, [])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => setDebounced(query.trim()), DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [query, open])

  useEffect(() => {
    if (!open || step !== 'choose' || mode !== 'listed') return
    const controller = new AbortController()
    const params = new URLSearchParams({ limit: String(RESULTS_LIMIT) })
    if (debounced.length >= MIN_QUERY) params.set('q', debounced)
    if (city.trim().length >= MIN_QUERY) params.set('ville', city.trim())
    if (region) params.set('region', region)
    if (type && !type.startsWith('group:')) params.set('type', type)
    setSearching(true)
    api.get(`/api/carte/etablissements?${params.toString()}`, { signal: controller.signal })
      .then(({ data }) => setResults(extractArray(data) as Facility[]))
      .catch(() => { if (!controller.signal.aborted) setResults([]) })
      .finally(() => { if (!controller.signal.aborted) setSearching(false) })
    return () => controller.abort()
  }, [open, step, mode, debounced, city, region, type])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !sending) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose, sending])

  useEffect(() => {
    if (open && step === 'choose' && mode === 'listed') {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 80)
      return () => window.clearTimeout(timer)
    }
  }, [open, step, mode])

  useEffect(() => { if (!open) reset() }, [open, reset])

  const filtered = useMemo(() => results.filter((item) => {
    const statut = String(item.statut ?? '').toLowerCase()
    if (filter === 'public' && statut !== 'public') return false
    if (filter === 'private' && statut === 'public') return false
    const verified = item.verificationStatut === 'VERIFIE'
    if (verification === 'verified' && !verified) return false
    if (verification === 'pending' && verified) return false
    if (type.startsWith('group:')) {
      const group = type.slice(6)
      const entry = catalogue?.types.find((candidate) => candidate.value === item.type)
      if (!entry || entry.groupe !== group) return false
    }
    return true
  }), [results, filter, verification, type, catalogue])

  const hasFilters = Boolean(city || region || type || filter !== 'all' || verification !== 'all')

  const clearFilters = () => {
    setCity(''); setRegion(''); setType(''); setFilter('all'); setVerification('all'); setHighlight(-1)
  }

  const submitAffiliation = async () => {
    if (!selected || sending) return
    setSending(true)
    try {
      await api.post('/api/affiliation_medecins', {
        etablissement: `/api/centre_de_santes/${selected.id}`,
        fonction: fonction.trim() || null,
        teleconsultation,
      })
      setSuccess(t('medecin.affiliations.joinSuccess'))
      setStep('done')
      onJoined()
    } catch (err: any) {
      const data = err?.response?.data
      toast.error(data?.detail || data?.message || data?.error || t('medecin.affiliations.actionErreur'))
    } finally {
      setSending(false)
    }
  }

  const submitRequest = async () => {
    if (sending) return
    setSending(true)
    try {
      await api.post('/api/demande_integration_etablissements', {
        nom: form.nom.trim(),
        ville: form.ville.trim() || null,
        region: form.region || null,
        type: form.type,
        adresse: form.adresse.trim() || null,
        telephone: form.telephone.trim() || null,
        emailPro: form.email.trim() || null,
        fonction: form.fonction.trim() || null,
        motif: form.motif.trim() || null,
      })
      setSuccess(t('medecin.affiliations.requestSuccess'))
      setStep('done')
      onJoined()
    } catch (err: any) {
      const data = err?.response?.data
      toast.error(data?.detail || data?.message || data?.error || t('medecin.affiliations.actionErreur'))
    } finally {
      setSending(false)
    }
  }

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlight((current) => Math.min(current + 1, filtered.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlight((current) => Math.max(current - 1, 0))
    } else if (event.key === 'Enter' && highlight >= 0 && filtered[highlight]) {
      event.preventDefault()
      setSelected(filtered[highlight])
      setStep('details')
    }
  }

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value })),
  })

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#06101F]/70 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={(event) => { if (event.target === event.currentTarget && !sending) onClose() }}
        >
          <motion.section
            role="dialog" aria-modal="true" aria-label={t('medecin.affiliations.joinTitle')}
            initial={{ opacity: 0, y: 12, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18 }}
            className="flex max-h-[min(90dvh,880px)] w-full max-w-4xl flex-col rounded-md border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0B1A33]"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5 dark:border-white/10">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-mint-600 dark:text-mint-300">
                  {step === 'done' ? t('medecin.affiliations.selected') : `${t('medecin.affiliations.stepOne')} · ${t('medecin.affiliations.stepTwo')}`}
                </p>
                <h2 className="mt-1 font-display text-xl font-semibold text-[#0F2C52] dark:text-white">
                  {step === 'done' ? t('medecin.affiliations.selected') : step === 'details' && mode === 'listed'
                    ? selected?.nom ?? t('medecin.affiliations.joinTitle')
                    : t('medecin.affiliations.joinTitle')}
                </h2>
                <p className="mt-1 text-[13px] leading-5 text-slate-500 dark:text-slate-400">{t('medecin.affiliations.joinIntro')}</p>
              </div>
              <button type="button" onClick={onClose} disabled={sending}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label={t('medecin.affiliations.close')}>
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              {step === 'done' ? (
                <div className="flex flex-col items-center py-12 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <CheckCircle2 className="h-7 w-7" />
                  </span>
                  <p className="mt-4 max-w-md text-[15px] font-semibold text-[#0F2C52] dark:text-white">{success}</p>
                  <button type="button" onClick={onClose}
                    className="mt-6 min-h-10 rounded-md bg-[#0F2C52] px-5 text-sm font-semibold text-white transition hover:bg-[#173A67]">
                    {t('medecin.affiliations.close')}
                  </button>
                </div>
              ) : step === 'details' && mode === 'listed' ? (
                <div className="mx-auto max-w-lg space-y-5">
                  <div className="rounded-md border border-slate-200 p-4 dark:border-white/10">
                    <p className="text-[15px] font-semibold text-[#0F2C52] dark:text-white">{selected?.nom}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      {selected?.ville && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{selected.ville}</span>}
                      {selected?.region && <span>{selected.region}</span>}
                      {selected?.type && <span>{typeLabel(selected.type)}</span>}
                    </p>
                  </div>
                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.functionLabel')}</span>
                    <input value={fonction} onChange={(e) => setFonction(e.target.value)}
                      placeholder={t('medecin.affiliations.functionPlaceholder')}
                      className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                  </label>
                  <label className="flex items-center gap-2.5 text-[13px] text-slate-700 dark:text-slate-200">
                    <input type="checkbox" checked={teleconsultation} onChange={(e) => setTeleconsultation(e.target.checked)}
                      className="h-4 w-4 rounded-sm border-slate-300 accent-[#0F8A6D]" />
                    {t('medecin.affiliations.teleconsultation')}
                  </label>
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setStep('choose')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">
                      <ChevronLeft className="h-4 w-4" />{t('medecin.affiliations.back')}
                    </button>
                    <button type="button" onClick={() => void submitAffiliation()} disabled={sending}
                      className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[#0F2C52] px-5 text-sm font-semibold text-white transition hover:bg-[#173A67] disabled:opacity-60">
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                      {t('medecin.affiliations.joinSubmit')}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-5 grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1 dark:bg-white/5" role="tablist">
                    {(['listed', 'unlisted'] as Mode[]).map((value) => (
                      <button key={value} type="button" role="tab" aria-selected={mode === value} onClick={() => { setMode(value); setSelected(null); setHighlight(-1) }}
                        className={`min-h-9 rounded-sm text-[13px] font-semibold transition ${mode === value ? 'bg-white text-[#0F2C52] shadow-sm dark:bg-white/10 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'}`}>
                        {t(`medecin.affiliations.tab${value === 'listed' ? 'Listed' : 'Unlisted'}`)}
                      </button>
                    ))}
                  </div>

                  {mode === 'listed' ? (
                    <div>
                      <label htmlFor={listId} className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">
                        {t('medecin.affiliations.searchLabel')}
                      </label>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <input
                          id={listId} ref={inputRef} type="search" autoComplete="off" role="combobox"
                          aria-expanded={filtered.length > 0} aria-controls="facility-results"
                          value={query} onChange={(e) => { setQuery(e.target.value); setHighlight(-1) }}
                          onKeyDown={onSearchKeyDown}
                          placeholder={t('medecin.affiliations.searchPlaceholder')}
                          className="h-11 w-full rounded-md border border-slate-200 bg-white pl-9 pr-10 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white"
                        />
                        {searching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" aria-hidden="true" />}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-1.5" role="group" aria-label={t('medecin.affiliations.filterAll')}>
                          {(['all', 'public', 'private'] as const).map((value) => (
                            <button key={value} type="button" onClick={() => { setFilter(value); setHighlight(-1) }}
                              aria-pressed={filter === value}
                              className={`min-h-8 rounded-md border px-3 text-xs font-semibold transition ${filter === value ? 'border-[#0F2C52] bg-[#0F2C52] text-white' : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5'}`}>
                              {t(`medecin.affiliations.filter${value === 'all' ? 'All' : value === 'public' ? 'Public' : 'Private'}`)}
                            </button>
                          ))}
                        </div>
                        <span className="text-xs tabular-nums text-slate-400">
                          {t('medecin.affiliations.resultCount', { count: filtered.length })}
                        </span>
                      </div>

                      <div className="mt-4 rounded-md border border-slate-200 p-3 dark:border-white/10">
                        <p className="mb-3 flex items-center gap-1.5 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                          <SlidersHorizontal className="h-3.5 w-3.5" />{t('medecin.affiliations.advancedFilters')}
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-4">
                          <input value={city} onChange={(e) => { setCity(e.target.value); setHighlight(-1) }}
                            aria-label={t('medecin.affiliations.filterCity')}
                            placeholder={t('medecin.affiliations.filterCityPlaceholder')}
                            className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                          <select value={region} onChange={(e) => { setRegion(e.target.value); setHighlight(-1) }}
                            aria-label={t('medecin.affiliations.filterRegion')}
                            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs outline-none focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white">
                            <option value="">{t('medecin.affiliations.filterRegionAll')}</option>
                            {(catalogue?.regions ?? []).map((item) => <option key={item} value={item}>{item}</option>)}
                          </select>
                          <select value={type} onChange={(e) => { setType(e.target.value); setHighlight(-1) }}
                            aria-label={t('medecin.affiliations.filterType')}
                            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs outline-none focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white">
                            <option value="">{t('medecin.affiliations.filterTypeAll')}</option>
                            {groups.map((group) => (
                              <option key={group} value={`group:${group}`}>
                                {t(`medecin.affiliations.group${group.charAt(0).toUpperCase()}${group.slice(1)}`)}
                              </option>
                            ))}
                          </select>
                          <select value={verification} onChange={(e) => { setVerification(e.target.value as typeof verification); setHighlight(-1) }}
                            aria-label={t('medecin.affiliations.filterVerification')}
                            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs outline-none focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white">
                            <option value="all">{t('medecin.affiliations.verifiedAll')}</option>
                            <option value="verified">{t('medecin.affiliations.verifiedYes')}</option>
                            <option value="pending">{t('medecin.affiliations.verifiedNo')}</option>
                          </select>
                        </div>
                        {hasFilters && (
                          <button type="button" onClick={clearFilters}
                            className="mt-2 text-[11px] font-semibold text-mint-700 hover:underline dark:text-mint-300">
                            {t('medecin.affiliations.resetFilters')}
                          </button>
                        )}
                      </div>

                      {query.trim().length < MIN_QUERY && !city && !region && !type && (
                        <p className="mt-3 text-xs text-slate-400">{t('medecin.affiliations.searchHint')}</p>
                      )}

                      <ul id="facility-results" role="listbox" className="mt-3 max-h-[320px] space-y-1.5 overflow-y-auto pr-1">
                        {filtered.map((item, index) => {
                          const verified = item.verificationStatut === 'VERIFIE'
                          return (
                            <li key={item.id} role="option" aria-selected={selected?.id === item.id || highlight === index}>
                              <button type="button" onMouseEnter={() => setHighlight(index)}
                                onClick={() => { setSelected(item); setStep('details') }}
                                className={`flex w-full items-start justify-between gap-3 rounded-md border px-3.5 py-3 text-left transition ${highlight === index || selected?.id === item.id ? 'border-mint-400 bg-mint-50/60 dark:bg-mint-400/10' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'}`}>
                                <span className="min-w-0">
                                  <span className="block truncate text-[14px] font-semibold text-[#0F2C52] dark:text-white">
                                    <Highlight text={item.nom} query={query} />
                                    {verified ? (
                                      <VerifiedMark
                                        className="ml-1 inline-block h-3.5 w-3.5 shrink-0 align-[-0.1em]"
                                        label={t('medecin.affiliations.verifiedFacility')}
                                      />
                                    ) : null}
                                  </span>
                                  <span className="mt-0.5 block truncate text-xs text-slate-500">
                                    {typeLabel(item.type)}
                                    {item.ville && <> · <Highlight text={item.ville} query={query} /></>}
                                    {item.region && <> · {item.region}</>}
                                  </span>
                                  {item.adresse && <span className="mt-0.5 block truncate text-[11px] text-slate-400">{item.adresse}</span>}
                                </span>
                                {!verified ? (
                                  <span className="shrink-0 text-[11px] font-semibold text-slate-400">
                                    {t('medecin.affiliations.unverifiedFacility')}
                                  </span>
                                ) : null}
                              </button>
                            </li>
                          )
                        })}
                      </ul>

                      {!searching && (query.trim().length >= MIN_QUERY || city || region || type) && filtered.length === 0 && (
                        <div className="mt-4 rounded-md border border-dashed border-slate-200 px-4 py-6 text-center">
                          <p className="text-sm text-slate-500">{t('medecin.affiliations.noResult')}</p>
                          <button type="button" onClick={() => setMode('unlisted')}
                            className="mt-3 min-h-9 rounded-md border border-slate-300 px-4 text-xs font-semibold text-[#0F2C52] transition hover:bg-slate-50 dark:border-white/20 dark:text-white dark:hover:bg-white/5">
                            {t('medecin.affiliations.tabUnlisted')}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void submitRequest() }}>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className="block sm:col-span-2">
                          <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.fieldName')} *</span>
                          <input required minLength={2} maxLength={180} {...field('nom')} placeholder={t('medecin.affiliations.fieldNamePlaceholder')}
                            className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                        </label>
                        <label className="block">
                          <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.fieldCity')} *</span>
                          <input required minLength={2} maxLength={100} {...field('ville')} placeholder={t('medecin.affiliations.fieldCityPlaceholder')}
                            className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                        </label>
                        <label className="block">
                          <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.fieldRegion')} *</span>
                          <select required value={form.region} onChange={(e) => setForm((c) => ({ ...c, region: e.target.value }))}
                            className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white">
                            <option value="">{t('medecin.affiliations.filterRegionAll')}</option>
                            {(catalogue?.regions ?? []).map((item) => <option key={item} value={item}>{item}</option>)}
                          </select>
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.fieldType')} *</span>
                          <select {...field('type')}
                            className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white">
                            {(catalogue?.types ?? []).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                          </select>
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.fieldAddress')}</span>
                          <input {...field('adresse')} placeholder={t('medecin.affiliations.fieldAddressPlaceholder')}
                            className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                        </label>
                        <label className="block">
                          <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.fieldPhone')}</span>
                          <input type="tel" {...field('telephone')}
                            className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                        </label>
                        <label className="block">
                          <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.fieldEmail')}</span>
                          <input type="email" {...field('email')}
                            className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.fieldFunction')}</span>
                          <input {...field('fonction')} placeholder={t('medecin.affiliations.functionPlaceholder')}
                            className="h-11 w-full rounded-md border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                        </label>
                        <label className="block sm:col-span-2">
                          <span className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.fieldReason')}</span>
                          <textarea rows={3} maxLength={1000} {...field('motif')} placeholder={t('medecin.affiliations.fieldReasonPlaceholder')}
                            className="w-full rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                        </label>
                      </div>
                      <p className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2.5 text-xs text-slate-500 dark:bg-white/5 dark:text-slate-400">
                        <BadgeCheck className="h-4 w-4 shrink-0 text-mint-600 dark:text-mint-300" />
                        {t('medecin.affiliations.verificationNote')}
                      </p>
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={onClose}
                          className="min-h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">
                          {t('medecin.affiliations.cancel')}
                        </button>
                        <button type="submit" disabled={sending}
                          className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[#0F2C52] px-5 text-sm font-semibold text-white transition hover:bg-[#173A67] disabled:opacity-60">
                          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                          {t('medecin.affiliations.requestSubmit')}
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
