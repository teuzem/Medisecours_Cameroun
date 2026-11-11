'use client'

import { useMemo, useRef, useState, type FormEvent } from 'react'
import { CalendarClock, ImagePlus, Loader2, Megaphone, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import api from '../../api/axios'
import { imgUrl } from '../../lib/config'
import {
  ANNONCE_CATEGORIES,
  type AnnonceCategorie,
  type AnnonceEtablissement,
  type AnnoncesResponse,
} from '../../lib/personnelActivity'

type FormState = {
  titre: string
  categorie: AnnonceCategorie
  contenu: string
  lien: string
  expireAt: string
}

const EMPTY_FORM: FormState = {
  titre: '',
  categorie: 'information',
  contenu: '',
  lien: '',
  expireAt: '',
}

const TONE: Record<AnnonceCategorie, string> = {
  information: 'border-[#dbe3ec] bg-[#f4f7fa] text-[#1e3a5f] dark:border-white/10 dark:bg-white/5 dark:text-slate-200',
  urgence: 'border-[#f0d4d4] bg-[#fdf3f3] text-[#9f1c1c] dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300',
  evenement: 'border-[#efe3c8] bg-[#fdf8ec] text-[#8a5a00] dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300',
  recrutement: 'border-[#ddd7f0] bg-[#f6f3fd] text-[#5140a8] dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-violet-300',
  service: 'border-[#d5e3ee] bg-[#f1f7fc] text-[#1e4f75] dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300',
  prevention: 'border-[#d2e9df] bg-[#eff9f4] text-[#11624c] dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300',
}

function formatDate(value: string | null, locale: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function toLocalInput(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

async function fetchAnnonces(url: string): Promise<AnnonceEtablissement[]> {
  const { data } = await api.get<AnnoncesResponse>(url, { params: { inclureExpirees: 1, limit: 30 } })
  return Array.isArray(data?.items) ? data.items : []
}

export default function AnnoncesPanel({ centreId }: { centreId: number }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'
  const fileInput = useRef<HTMLInputElement>(null)
  const { data, error, isLoading, mutate } = useSWR<AnnonceEtablissement[]>(
    `/api/etablissements/${centreId}/annonces`,
    fetchAnnonces,
    { revalidateOnFocus: false },
  )
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [image, setImage] = useState<File | null>(null)
  const [removeImage, setRemoveImage] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; texte: string } | null>(null)

  const ordered = useMemo(
    () => [...(data ?? [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [data],
  )

  function openCreate() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setImage(null)
    setRemoveImage(false)
    setMessage(null)
    setFormOpen(true)
  }

  function openEdit(annonce: AnnonceEtablissement) {
    setEditingId(annonce.id)
    setForm({
      titre: annonce.titre,
      categorie: annonce.categorie,
      contenu: annonce.contenu,
      lien: annonce.lien ?? '',
      expireAt: toLocalInput(annonce.expireAt),
    })
    setImage(null)
    setRemoveImage(false)
    setMessage(null)
    setFormOpen(true)
  }

  function closeForm() {
    setFormOpen(false)
    setEditingId(null)
    setForm(EMPTY_FORM)
    setImage(null)
    setRemoveImage(false)
    if (fileInput.current) fileInput.current.value = ''
  }

  function validate(): string | null {
    if (form.titre.trim().length < 3) return t('etablissement.annonces.validation.titre')
    if (form.contenu.trim().length < 3) return t('etablissement.annonces.validation.contenu')
    if (form.lien.trim() && !/^https?:\/\/\S+$/i.test(form.lien.trim())) return t('etablissement.annonces.validation.lien')
    if (form.expireAt) {
      const expire = new Date(form.expireAt)
      if (Number.isNaN(expire.getTime()) || expire.getTime() <= Date.now()) return t('etablissement.annonces.validation.expire')
    }
    return null
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const invalid = validate()
    if (invalid) {
      setMessage({ type: 'err', texte: invalid })
      return
    }

    setSaving(true)
    setMessage(null)
    const data = new FormData()
    data.append('titre', form.titre.trim())
    data.append('contenu', form.contenu.trim())
    data.append('categorie', form.categorie)
    data.append('lien', form.lien.trim())
    data.append('expireAt', form.expireAt ? new Date(form.expireAt).toISOString() : '')
    if (image) data.append('image', image)
    if (removeImage && !image) data.append('supprimerImage', '1')

    try {
      if (editingId !== null) {
        await api.post(`/api/annonces/${editingId}`, data)
        setMessage({ type: 'ok', texte: t('etablissement.annonces.modifiee') })
      } else {
        await api.post(`/api/etablissements/${centreId}/annonces`, data)
        setMessage({ type: 'ok', texte: t('etablissement.annonces.publiee') })
      }
      closeForm()
      await mutate()
    } catch (err) {
      const detail = (err as { response?: { data?: { detail?: string; error?: string } } })?.response?.data
      setMessage({
        type: 'err',
        texte: detail?.detail || detail?.error || t('etablissement.annonces.erreur'),
      })
    } finally {
      setSaving(false)
    }
  }

  async function remove(annonce: AnnonceEtablissement) {
    if (!window.confirm(t('etablissement.annonces.supprimerConfirmation'))) return
    setDeletingId(annonce.id)
    setMessage(null)
    try {
      await api.delete(`/api/annonces/${annonce.id}`)
      await mutate()
      setMessage({ type: 'ok', texte: t('etablissement.annonces.supprimee') })
    } catch (err) {
      const detail = (err as { response?: { data?: { detail?: string; error?: string } } })?.response?.data
      setMessage({
        type: 'err',
        texte: detail?.detail || detail?.error || t('etablissement.annonces.erreur'),
      })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#E1DCD0] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33]">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#EAF0F7] text-[#1E3A5F] dark:bg-white/5 dark:text-emerald-300">
            <Megaphone className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">{t('etablissement.annonces.titre')}</h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-6 text-[#6B7C93] dark:text-slate-300">
              {t('etablissement.annonces.intro')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 text-sm font-semibold text-white transition hover:bg-[#142B44] dark:bg-emerald-600 dark:hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('etablissement.annonces.nouvelle')}
        </button>
      </header>

      {message ? (
        <p
          role="status"
          className={`rounded-lg border px-4 py-3 text-[13px] leading-6 ${
            message.type === 'ok'
              ? 'border-[#cfe8dd] bg-[#f2fbf7] text-[#11624c] dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200'
              : 'border-[#f0d4d4] bg-[#fdf3f3] text-[#9f1c1c] dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300'
          }`}
        >
          {message.texte}
        </p>
      ) : null}

      {formOpen ? (
        <form onSubmit={submit} className="rounded-xl border border-[#E1DCD0] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33]">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {editingId !== null ? t('etablissement.annonces.modifierTitre') : t('etablissement.annonces.nouvelleTitre')}
            </h3>
            <button type="button" onClick={closeForm} className="rounded-lg p-2 text-[#6B7C93] hover:bg-[#F3F0E8] dark:hover:bg-white/5" aria-label={t('etablissement.annonces.fermer')}>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-[13px] font-medium text-[#42556C] dark:text-slate-300 sm:col-span-2">
              {t('etablissement.annonces.titreChamp')}
              <input
                value={form.titre}
                maxLength={160}
                required
                disabled={saving}
                placeholder={t('etablissement.annonces.titrePlaceholder')}
                onChange={(event) => setForm({ ...form, titre: event.target.value })}
                className="min-h-10 rounded-lg border border-[#D8DEE6] bg-[#FCFCFB] px-3 text-sm text-slate-900 focus:border-[#9FB2C7] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </label>
            <label className="grid gap-1.5 text-[13px] font-medium text-[#42556C] dark:text-slate-300">
              {t('etablissement.annonces.categorie')}
              <select
                value={form.categorie}
                disabled={saving}
                onChange={(event) => setForm({ ...form, categorie: event.target.value as AnnonceCategorie })}
                className="min-h-10 rounded-lg border border-[#D8DEE6] bg-[#FCFCFB] px-3 text-sm text-slate-900 focus:border-[#9FB2C7] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
              >
                {ANNONCE_CATEGORIES.map((categorie) => (
                  <option key={categorie} value={categorie}>
                    {t(`etablissement.annonces.categories.${categorie}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-[13px] font-medium text-[#42556C] dark:text-slate-300">
              {t('etablissement.annonces.expire')}
              <input
                type="datetime-local"
                value={form.expireAt}
                disabled={saving}
                onChange={(event) => setForm({ ...form, expireAt: event.target.value })}
                className="min-h-10 rounded-lg border border-[#D8DEE6] bg-[#FCFCFB] px-3 text-sm text-slate-900 focus:border-[#9FB2C7] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </label>
            <label className="grid gap-1.5 text-[13px] font-medium text-[#42556C] dark:text-slate-300 sm:col-span-2">
              {t('etablissement.annonces.contenu')}
              <textarea
                value={form.contenu}
                maxLength={2000}
                required
                rows={4}
                disabled={saving}
                placeholder={t('etablissement.annonces.contenuPlaceholder')}
                onChange={(event) => setForm({ ...form, contenu: event.target.value })}
                className="rounded-lg border border-[#D8DEE6] bg-[#FCFCFB] px-3 py-2 text-sm leading-6 text-slate-900 focus:border-[#9FB2C7] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </label>
            <label className="grid gap-1.5 text-[13px] font-medium text-[#42556C] dark:text-slate-300 sm:col-span-2">
              {t('etablissement.annonces.lien')}
              <input
                type="url"
                value={form.lien}
                maxLength={500}
                disabled={saving}
                placeholder="https://"
                onChange={(event) => setForm({ ...form, lien: event.target.value })}
                className="min-h-10 rounded-lg border border-[#D8DEE6] bg-[#FCFCFB] px-3 text-sm text-slate-900 focus:border-[#9FB2C7] focus:bg-white focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              disabled={saving}
              onChange={(event) => {
                setImage(event.target.files?.[0] ?? null)
                setRemoveImage(false)
                event.target.value = ''
              }}
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => fileInput.current?.click()}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#E1DCD0] px-3 text-[13px] font-semibold text-[#1E3A5F] hover:bg-[#F6F4EE] dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              {image ? image.name : t('etablissement.annonces.choisirImage')}
            </button>
            {editingId !== null && ordered.find((item) => item.id === editingId)?.imageUrl && !removeImage && !image ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => setRemoveImage(true)}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#f0d4d4] px-3 text-[13px] font-semibold text-[#9f1c1c] hover:bg-[#fdf3f3] dark:border-red-500/25 dark:text-red-300 dark:hover:bg-red-500/10"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t('etablissement.annonces.retirerImage')}
              </button>
            ) : null}
            {removeImage ? <span className="text-[12px] text-[#6B7C93] dark:text-slate-400">{t('etablissement.annonces.imageRetiree')}</span> : null}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={closeForm}
              disabled={saving}
              className="inline-flex min-h-10 items-center rounded-lg border border-[#E1DCD0] px-4 text-[13px] font-semibold text-[#42556C] hover:bg-[#F6F4EE] dark:border-white/15 dark:text-slate-300 dark:hover:bg-white/5"
            >
              {t('etablissement.annonces.annuler')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#1E3A5F] px-4 text-[13px] font-semibold text-white hover:bg-[#142B44] disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-700"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {editingId !== null ? t('etablissement.annonces.enregistrer') : t('etablissement.annonces.publier')}
            </button>
          </div>
        </form>
      ) : null}

      {isLoading ? (
        <p className="rounded-xl border border-[#E1DCD0] bg-white px-4 py-6 text-center text-[13px] text-[#6B7C93] dark:border-white/10 dark:bg-[#0B1A33] dark:text-slate-300">
          {t('etablissement.annonces.chargement')}
        </p>
      ) : error ? (
        <div className="rounded-xl border border-[#E1DCD0] bg-white px-4 py-6 text-center dark:border-white/10 dark:bg-[#0B1A33]">
          <p className="text-[13px] text-[#6B7C93] dark:text-slate-300">{t('etablissement.annonces.erreurChargement')}</p>
          <button
            type="button"
            onClick={() => { void mutate() }}
            className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#E1DCD0] px-3 text-[13px] font-semibold text-[#1E3A5F] hover:bg-[#F6F4EE] dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('etablissement.annonces.reessayer')}
          </button>
        </div>
      ) : ordered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E1DCD0] bg-white px-4 py-10 text-center dark:border-white/15 dark:bg-[#0B1A33]">
          <Megaphone className="mx-auto h-6 w-6 text-[#8793A3]" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{t('etablissement.annonces.vide')}</p>
          <p className="mt-1 text-[13px] text-[#6B7C93] dark:text-slate-300">{t('etablissement.annonces.videDesc')}</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {ordered.map((annonce) => {
            const expiree = annonce.expiree
            return (
              <article key={annonce.id} className="rounded-xl border border-[#E1DCD0] bg-white p-5 dark:border-white/10 dark:bg-[#0B1A33]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${TONE[annonce.categorie] ?? TONE.information}`}>
                        {t(`etablissement.annonces.categories.${annonce.categorie}`)}
                      </span>
                      {expiree ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#E1DCD0] bg-[#F6F4EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#6B7C93] dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                          <CalendarClock className="h-3 w-3" aria-hidden="true" />
                          {t('etablissement.annonces.expiree')}
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{annonce.titre}</h3>
                    <p className="mt-1 line-clamp-3 text-[13px] leading-6 text-[#42556C] dark:text-slate-300">{annonce.contenu}</p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#8793A3] dark:text-slate-400">
                      <span>{formatDate(annonce.createdAt, locale)}</span>
                      {annonce.expireAt ? (
                        <span>
                          {t('etablissement.annonces.jusquAu', { date: formatDate(annonce.expireAt, locale) })}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(annonce)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-[#1E3A5F] hover:bg-[#F3F0E8] dark:text-slate-200 dark:hover:bg-white/5"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('etablissement.annonces.modifier')}
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === annonce.id}
                      onClick={() => void remove(annonce)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-[#9f1c1c] hover:bg-[#fdf3f3] disabled:opacity-60 dark:text-red-300 dark:hover:bg-red-500/10"
                    >
                      {deletingId === annonce.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      {t('etablissement.annonces.supprimer')}
                    </button>
                  </div>
                </div>
                {annonce.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- image d'annonce téléversée
                  <img
                    src={imgUrl(annonce.imageUrl) ?? annonce.imageUrl}
                    alt=""
                    loading="lazy"
                    className="mt-3 max-h-56 w-full rounded-lg border border-[#E1DCD0] object-cover dark:border-white/10"
                  />
                ) : null}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
