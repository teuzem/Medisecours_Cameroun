'use client'

import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { Activity, Ambulance, ClipboardList, Package, Users } from 'lucide-react'

import api from '../../../api/axios'
import GlassCard from '../../../components/ui/GlassCard'
import StatCard from '../../../components/ui/StatCard'

type DashboardPayload = {
  typePersonnel?: string
  etablissement?: { id: number; nom: string }
  stats?: any
  dossiers?: { total: number; visites: number; statuts: Record<string, number> }
}

/**
 * Bandeau d'indicateurs du poste, commun aux pages opérationnelles
 * (accueil, soins, pharmacie, ambulance).
 *
 * Les chiffres proviennent du même endpoint que le tableau de bord : une
 * seule source de vérité, et chaque soignant voit l'état de son poste sans
 * quitter son outil de travail.
 */
export default function PosteIndicateurs() {
  const { t } = useTranslation()

  const { data, error, mutate } = useSWR<DashboardPayload>(
    '/api/personnel/dashboard',
    async (url: string) => {
      const res = await api.get(url)
      return res.data
    },
    { revalidateOnFocus: false, keepPreviousData: true, shouldRetryOnError: false },
  )

  if (error && !data) {
    return (
      <GlassCard className="mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-xs font-medium text-[#6B7280] dark:text-white/50">
          {t('personnel.posteIndicateurs.erreur')}
        </p>
        <button
          type="button"
          onClick={() => void mutate()}
          className="inline-flex min-h-8 items-center rounded-lg border border-[#E5E7EB] px-3 text-xs font-semibold text-[#374151] transition hover:bg-[#F3F4F6] dark:border-white/10 dark:text-white/70 dark:hover:bg-white/10"
        >
          {t('personnel.commun.reessayer')}
        </button>
      </GlassCard>
    )
  }

  if (!data) return null

  const type = data.typePersonnel
  const stats = data.stats ?? {}

  return (
    <GlassCard className="mb-4 p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {type === 'RECEPTIONNISTE' && (
          <>
            <StatCard label={t('personnel.dashboard.dossiersOuverts')} value={stats?.dossiersOuverts ?? 0} icon={ClipboardList} tile="blue" />
            <StatCard label={t('personnel.dashboard.admissionsJour')} value={stats?.admissionsJour ?? 0} icon={Users} tile="mint" />
          </>
        )}
        {(type === 'INFIRMIER' || type === 'AIDE_SOIGNANT') && (
          <>
            <StatCard label={t('personnel.dashboard.soinsPlanifies')} value={stats?.soins?.PLANIFIE ?? 0} icon={Activity} tile="blue" />
            <StatCard label={t('personnel.dashboard.soinsRealisesJour')} value={stats?.realisesJour ?? 0} icon={ClipboardList} tile="mint" />
          </>
        )}
        {(type === 'TECHNICIEN_LABO' || type === 'MANIPULATEUR_RADIO') && (
          <>
            <StatCard label={t('personnel.dashboard.resultatsJour')} value={stats?.resultatsJour ?? 0} icon={Activity} tile="blue" />
            <StatCard label={t('personnel.dashboard.documentsJour')} value={stats?.documentsJour ?? 0} icon={ClipboardList} tile="mint" />
          </>
        )}
        {type === 'ARCHIVISTE' && (
          <>
            <StatCard label={t('personnel.dashboard.dossiersOuverts')} value={stats?.dossiersOuverts ?? 0} icon={ClipboardList} tile="blue" />
            <StatCard label={t('personnel.dashboard.admissionsJour')} value={stats?.admissionsJour ?? 0} icon={Users} tile="mint" />
          </>
        )}
        {type === 'PHARMACIEN' && (
          <>
            <StatCard label={t('personnel.dashboard.ordonnancesRecues')} value={stats?.ordonnances?.RECUE ?? 0} icon={Package} tile="blue" />
            <StatCard label={t('personnel.dashboard.aAdministrer')} value={stats?.ordonnances?.A_ADMINISTRER ?? 0} icon={ClipboardList} tile="mint" />
          </>
        )}
        {type === 'AMBULANCIER' && (
          <>
            <StatCard label={t('personnel.dashboard.interventionsJour')} value={stats?.interventionsJour ?? 0} icon={Ambulance} tile="red" />
            <StatCard label={t('personnel.dashboard.sosEnCours')} value={stats?.sos?.EN_COURS ?? 0} icon={Activity} tile="amber" />
          </>
        )}

        {data.dossiers && (
          <>
            <StatCard label={t('personnel.dossier.visites')} value={data.dossiers.visites ?? 0} icon={ClipboardList} tile="violet" />
            <StatCard label={t('personnel.dashboard.repartitionDossiers')} value={data.dossiers.total ?? 0} icon={Users} tile="teal" />
          </>
        )}
      </div>
    </GlassCard>
  )
}
