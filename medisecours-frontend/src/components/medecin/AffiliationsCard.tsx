'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle, CheckCircle2, Clock, Loader2, MapPin, Plus, RefreshCw, Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import FacilityJoinDialog from './FacilityJoinDialog'

interface Affiliation {
  id: number
  statut: string
  fonction: string | null
  teleconsultation: boolean
  createdAt: string
  etablissement: { id: number; nom: string; ville: string | null } | null
}

interface DemandeIntegration {
  id: number
  nom: string
  ville: string | null
  type: string | null
  statut: string
  createdAt: string
}

const STATUT_COULEUR: Record<string, string> = {
  EN_ATTENTE: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  ACCEPTEE: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  REFUSEE: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30',
  SUSPENDUE: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/15',
}

/** Tableau de bord médecin : rattachements et demandes d'intégration. */
export default function AffiliationsCard() {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : 'fr-FR'

  const [items, setItems] = useState<Affiliation[]>([])
  const [demandes, setDemandes] = useState<DemandeIntegration[]>([])
  const [loading, setLoading] = useState(true)
  const [erreur, setErreur] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; texte: string } | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const charger = useCallback(async () => {
    try {
      const { data } = await api.get('/api/medecin/affiliations')
      setItems(Array.isArray(data?.affiliations) ? data.affiliations : [])
      setDemandes(Array.isArray(data?.demandesIntegration) ? data.demandesIntegration : [])
      setErreur(false)
    } catch {
      setErreur(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void charger() }, [charger])

  const retirer = async (affiliation: Affiliation) => {
    setBusyId(affiliation.id)
    setMessage(null)
    try {
      await api.delete(`/api/affiliation_medecins/${affiliation.id}`)
      setMessage({ type: 'ok', texte: t('medecin.affiliations.retireOk') })
      await charger()
    } catch (err: any) {
      const data = err?.response?.data
      setMessage({
        type: 'err',
        texte: data?.detail || data?.message || data?.error || t('medecin.affiliations.actionErreur'),
      })
    } finally {
      setBusyId(null)
    }
  }

  const dateCourte = (iso: string): string => {
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso))
    } catch {
      return new Date(iso).toLocaleDateString(locale)
    }
  }

  const pendingCount = demandes.filter((item) => item.statut === 'EN_ATTENTE').length

  return (
    <>
      <section className="dashboard-panel rounded-md p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#0F2C52] dark:text-white">
              {t('medecin.affiliations.titre')}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('medecin.affiliations.intro')}</p>
          </div>
          <button
            type="button"
            onClick={() => void charger()}
            aria-label={t('sos.actualiser')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-400 transition hover:bg-slate-50 hover:text-slate-700 dark:border-white/10 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {message && (
          <div
            role={message.type === 'ok' ? 'status' : 'alert'}
            className={`mb-4 flex items-center gap-2 rounded-md border px-3 py-2.5 text-xs font-semibold ${
              message.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
                : 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400'
            }`}
          >
            {message.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
            {message.texte}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('medecin.affiliations.chargement')}
          </div>
        ) : erreur ? (
          <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {t('medecin.affiliations.erreurChargement')}
          </div>
        ) : (
          <>
            {pendingCount > 0 && (
              <div className="mb-3 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                <Clock className="h-4 w-4 shrink-0" />
                {pendingCount} {t('medecin.affiliations.pendingBadge')}
              </div>
            )}

            {items.length > 0 ? (
              <ul className="space-y-2.5">
                {items.map((aff) => (
                  <li
                    key={aff.id}
                    className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-slate-900/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {aff.etablissement?.nom ?? '-'}
                        </p>
                        <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${STATUT_COULEUR[aff.statut] ?? STATUT_COULEUR.SUSPENDUE}`}>
                          {t(`affiliation.statut.${aff.statut}`)}
                        </span>
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {aff.etablissement?.ville && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />{aff.etablissement.ville}
                          </span>
                        )}
                        {aff.fonction && <span>{aff.fonction}</span>}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />{dateCourte(aff.createdAt)}
                        </span>
                      </p>
                    </div>

                    {aff.statut !== 'ACCEPTEE' && (
                      <button
                        type="button"
                        onClick={() => void retirer(aff)}
                        disabled={busyId === aff.id}
                        title={t('medecin.affiliations.retirer')}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-400 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:border-white/10 dark:hover:bg-red-500/10"
                      >
                        {busyId === aff.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-md border border-dashed border-slate-200 px-4 py-7 text-center dark:border-white/10">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('medecin.affiliations.aucune')}</p>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500 dark:text-slate-400">
                  {t('medecin.affiliations.aucuneDesc')}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-md bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#173A67]"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('medecin.affiliations.rejoindre')}
            </button>
          </>
        )}
      </section>

      <FacilityJoinDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onJoined={() => void charger()}
      />
    </>
  )
}
