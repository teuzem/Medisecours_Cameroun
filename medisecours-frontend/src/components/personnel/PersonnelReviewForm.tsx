'use client'

import { useId, useRef, useState } from 'react'
import { isAxiosError } from 'axios'
import {
  CheckCircle2,
  LoaderCircle,
  MessageSquareText,
  Pencil,
  Star,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import api from '@/api/axios'
import { useToast } from '@/components/ui/Toast'

export type AvisExistant = {
  id: number
  note: number
  commentaire: string | null
  createdAt?: string
  updatedAt?: string | null
}

/**
 * Formulaire de notation d'un professionnel de santé.
 *
 * Le composant est remonté avec une clé différente selon l'avis existant :
 * les champs partent donc des valeurs du serveur sans effet de synchronisation.
 * La publication et la mise à jour passent par le même endpoint, qui applique
 * la règle « un avis par patient et par personnel ».
 */
export default function PersonnelReviewForm({
  personnelId,
  monAvis,
  onSaved,
  onDeleted,
}: {
  personnelId: string
  monAvis: AvisExistant | null
  onSaved: (avis: AvisExistant) => Promise<unknown> | unknown
  onDeleted: () => Promise<unknown> | unknown
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const formId = useId()
  const firstRadio = useRef<HTMLInputElement>(null)
  const commentInput = useRef<HTMLTextAreaElement>(null)
  // Verrou synchrone : couvre deux événements avant le prochain rendu React.
  const busy = useRef(false)
  const [note, setNote] = useState(monAvis?.note ?? 0)
  const [hoveredNote, setHoveredNote] = useState(0)
  const [commentaire, setCommentaire] = useState(monAvis?.commentaire ?? '')
  const [sending, setSending] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [invalidField, setInvalidField] = useState<'note' | 'commentaire' | null>(null)

  const mutationError = (err: unknown) => {
    const body = isAxiosError(err) ? err.response?.data : null
    const message = body?.detail || body?.error
    setError(typeof message === 'string' ? message : t('personnel.profil.avisEchec'))
  }

  const refresh = async (callback: () => Promise<unknown> | unknown) => {
    try {
      await callback()
    } catch {
      toast.info(t('personnel.profil.avisActualisationEchec', {
        defaultValue: 'Modification enregistrée. La liste n’a pas pu être actualisée ; rechargez la page pour la vérifier.',
      }))
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy.current) return
    setError(null)
    setInvalidField(null)
    if (note < 1 || note > 5) {
      setError(t('personnel.profil.noteObligatoire'))
      setInvalidField('note')
      firstRadio.current?.focus()
      return
    }
    const text = commentaire.trim()
    if (text && (text.length < 5 || text.length > 2000)) {
      setError(t('personnel.profil.commentaireLongueur', { defaultValue: 'Le commentaire doit contenir entre 5 et 2 000 caractères.' }))
      setInvalidField('commentaire')
      commentInput.current?.focus()
      return
    }
    busy.current = true
    setSending(true)
    try {
      const { data } = await api.post<{ avis: AvisExistant }>('/api/avis-personnel', { personnelId, note, commentaire: text })
      toast.success(monAvis ? t('personnel.profil.avisMisAJour') : t('personnel.profil.avisPublie'))
      await refresh(() => onSaved(data.avis))
    } catch (err: unknown) {
      mutationError(err)
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  const remove = async () => {
    if (busy.current || !monAvis) return
    if (!window.confirm(t('personnel.profil.avisSupprimerConfirmation'))) return
    busy.current = true
    setDeleting(true)
    setError(null)
    setInvalidField(null)
    try {
      await api.delete(`/api/avis-personnel/${monAvis.id}`)
      toast.success(t('personnel.profil.avisSupprime'))
      await refresh(onDeleted)
    } catch (err: unknown) {
      mutationError(err)
    } finally {
      busy.current = false
      setDeleting(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-labelledby={`${formId}-title`} aria-busy={sending || deleting} className="mt-6 rounded-lg border border-gray-200 bg-sable p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2.5">
        {monAvis ? (
          <Pencil className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
        ) : (
          <MessageSquareText className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
        )}
        <h3 id={`${formId}-title`} className="text-base font-semibold text-primary-900">
          {monAvis ? t('personnel.profil.avisModifierTitre') : t('personnel.profil.noterTitre')}
        </h3>
        {monAvis ? (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[#E7F7F0] px-2 py-1 text-[10px] font-bold text-[#14735A]">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            {t('personnel.profil.avisPublieBadge')}
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-sm leading-6 text-gray-600">
        {monAvis ? t('personnel.profil.avisModifierAide') : t('personnel.profil.noterAide')}
      </p>
      <fieldset disabled={sending || deleting} className="mt-4 min-w-0" aria-describedby={invalidField === 'note' ? `${formId}-error` : undefined}>
        <legend className="text-sm font-semibold text-primary-900">
          {t('personnel.profil.noteLabel', { defaultValue: 'Votre note (obligatoire)' })}
        </legend>
        <div className="flex flex-wrap gap-1">
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value} className="relative cursor-pointer" onMouseEnter={() => setHoveredNote(value)} onMouseLeave={() => setHoveredNote(0)}>
              <input
                ref={value === 1 ? firstRadio : undefined}
                type="radio"
                name={`${formId}-note`}
                value={value}
                required
                checked={note === value}
                onChange={() => { setNote(value); if (invalidField === 'note') { setError(null); setInvalidField(null) } }}
                aria-label={t('personnel.profil.noteAria', { note: value })}
                aria-invalid={invalidField === 'note'}
                className="peer sr-only"
              />
              <span className="grid h-11 w-11 place-items-center rounded-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-500 peer-disabled:opacity-60">
                <Star className={`h-7 w-7 ${value <= (hoveredNote || note) ? 'fill-amber-400 text-amber-700' : 'text-gray-500'}`} aria-hidden="true" />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor={`${formId}-commentaire`} className="mt-4 block text-sm font-semibold text-primary-900">
        {t('personnel.profil.commentaireLabel', { defaultValue: 'Votre commentaire (facultatif)' })}
      </label>
      <textarea
        ref={commentInput}
        id={`${formId}-commentaire`}
        value={commentaire}
        onChange={(event) => setCommentaire(event.target.value)}
        disabled={sending || deleting}
        minLength={5}
        maxLength={2000}
        rows={4}
        aria-invalid={invalidField === 'commentaire'}
        aria-describedby={`${formId}-help${invalidField === 'commentaire' ? ` ${formId}-error` : ''}`}
        placeholder={t('personnel.profil.commentairePlaceholder')}
        className="mt-2 w-full resize-y rounded-lg border border-gray-300 bg-white p-3 text-base leading-7 text-primary-900 placeholder:text-gray-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
      />
      {error ? <p id={`${formId}-error`} role="alert" className="mt-3 text-base font-medium text-urgence-700 [overflow-wrap:anywhere]">{error}</p> : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p id={`${formId}-help`} className="text-sm leading-6 text-gray-600">{t('personnel.profil.avisRegle')}</p>
        <div className="flex flex-wrap items-center gap-2">
          {monAvis ? (
            <button
              type="button"
              onClick={() => void remove()}
              disabled={deleting || sending}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border-2 border-primary-500 bg-white px-4 text-sm font-semibold text-primary-500 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-60"
            >
              {deleting ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {t('personnel.profil.avisSupprimer')}
            </button>
          ) : null}
          <button
            type="submit"
            disabled={sending || deleting}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-500 px-4 text-sm font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-60"
          >
            {sending ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {sending
              ? t('personnel.profil.envoi')
              : monAvis
                ? t('personnel.profil.avisMettreAJour')
                : t('personnel.profil.publier')}
          </button>
        </div>
      </div>
    </form>
  )
}
