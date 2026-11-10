'use client'

import { useState } from 'react'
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

type AvisExistant = {
  id: number
  note: number
  commentaire: string | null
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
  onSaved: () => Promise<unknown> | unknown
  onDeleted: () => Promise<unknown> | unknown
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const [note, setNote] = useState(monAvis?.note ?? 0)
  const [hoveredNote, setHoveredNote] = useState(0)
  const [commentaire, setCommentaire] = useState(monAvis?.commentaire ?? '')
  const [sending, setSending] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (note < 1) {
      toast.error(t('personnel.profil.noteObligatoire'))
      return
    }
    setSending(true)
    try {
      await api.post('/api/avis-personnel', {
        personnelId,
        note,
        commentaire: commentaire.trim(),
      })
      await onSaved()
      toast.success(monAvis ? t('personnel.profil.avisMisAJour') : t('personnel.profil.avisPublie'))
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.response?.data?.error || t('personnel.profil.avisEchec'))
    } finally {
      setSending(false)
    }
  }

  const remove = async () => {
    if (!monAvis) return
    if (!window.confirm(t('personnel.profil.avisSupprimerConfirmation'))) return
    setDeleting(true)
    try {
      await api.delete(`/api/avis-personnel/${monAvis.id}`)
      await onDeleted()
      toast.success(t('personnel.profil.avisSupprime'))
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || err?.response?.data?.error || t('personnel.profil.avisEchec'))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 rounded-xl border border-[#E3E8EE] bg-[#F8FAFC] p-4">
      <div className="flex flex-wrap items-center gap-2.5">
        {monAvis ? (
          <Pencil className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
        ) : (
          <MessageSquareText className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
        )}
        <p className="text-[13px] font-semibold text-[#243950]">
          {monAvis ? t('personnel.profil.avisModifierTitre') : t('personnel.profil.noterTitre')}
        </p>
        {monAvis ? (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[#E7F7F0] px-2 py-1 text-[10px] font-bold text-[#14735A]">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            {t('personnel.profil.avisPublieBadge')}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 text-[11px] leading-5 text-[#7B889A]">
        {monAvis ? t('personnel.profil.avisModifierAide') : t('personnel.profil.noterAide')}
      </p>
      <div className="mt-3 flex items-center gap-1" role="radiogroup" aria-label={t('personnel.profil.noterTitre')}>
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={note === value}
            aria-label={t('personnel.profil.noteAria', { note: value })}
            onClick={() => setNote(value)}
            onMouseEnter={() => setHoveredNote(value)}
            onMouseLeave={() => setHoveredNote(0)}
            className="rounded-md p-0.5 transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F]/30"
          >
            <Star
              className={`h-6 w-6 ${
                value <= (hoveredNote || note) ? 'fill-amber-400 text-amber-400' : 'text-[#D4DAE2]'
              }`}
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
      <textarea
        value={commentaire}
        onChange={(event) => setCommentaire(event.target.value)}
        minLength={5}
        maxLength={2000}
        rows={3}
        placeholder={t('personnel.profil.commentairePlaceholder')}
        className="mt-3 w-full resize-y rounded-lg border border-[#DDE3EA] bg-white p-3 text-[13px] leading-6 text-[#142B44] outline-none transition placeholder:text-[#A2ACB8] focus:border-[#1E3A5F] focus:ring-4 focus:ring-[#1E3A5F]/8"
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[10px] text-[#98A3B1]">{t('personnel.profil.avisRegle')}</p>
        <div className="flex flex-wrap items-center gap-2">
          {monAvis ? (
            <button
              type="button"
              onClick={() => void remove()}
              disabled={deleting || sending}
              className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[#F0C9C9] bg-white px-3.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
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
            className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[#1E3A5F] px-4 text-xs font-semibold text-white transition hover:bg-[#142B44] disabled:opacity-60"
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
