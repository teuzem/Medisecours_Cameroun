'use client'

import { useEffect, useState, use } from 'react'
import Link from 'next/link'
import { ArrowLeft, Filter } from 'lucide-react'
import api from '../../../api/axios'
import MaladieCard from '../../../components/cards/MaladieCard'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import EmptyState from '../../../components/ui/EmptyState'
import { useToast } from '../../../components/ui/Toast'
import { CategoryIcon } from '../../../components/ui/CategoryIcon'
import { useTranslation } from 'react-i18next'
import { severityLabelKey } from '../../../lib/domainLabels'

const GRAVITES = ['LÉGÈRE', 'MODÉRÉE', 'SÉVÈRE', 'CRITIQUE', 'VARIABLE']

export default function CategoryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { t } = useTranslation()
  const sevLabel = (g: string) => { const k = severityLabelKey(g); return k ? t(k) : g }
  const [category, setCategory] = useState<any>(null)
  const [maladies, setMaladies] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [gravite, setGravite] = useState('')
  const [notFound, setNotFound] = useState(false)
  const toast = useToast()

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const catRes = await api.get(`/api/categories/${id}`)
        if (!active) return
        setCategory(catRes.data)

        const malRes = await api.get(`/api/maladies?categorie=/api/categories/${id}`)
        if (!active) return
        const raw = malRes.data['hydra:member'] ?? malRes.data?.member ?? malRes.data
        setMaladies(Array.isArray(raw) ? raw : [])
      } catch (err: any) {
        if (!active) return
        if (err.response?.status === 404) setNotFound(true)
        else toast.error(t('visitor.categories.loadError'))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [id, toast, t])

  const filtered = gravite ? maladies.filter((m: any) => m.niveauGravite === gravite) : maladies

  if (loading) return <LoadingSpinner label={t('visitor.categories.loading')} />
  if (notFound || !category) {
    return (
      <div className="mx-auto w-full max-w-[1240px] px-4 py-12 sm:px-6 lg:px-8">
        <EmptyState
          title={t('visitor.categories.emptyTitle')}
          description={t('visitor.categories.emptyDesc')}
          action={<Link href="/maladies" className="text-mint-600 font-semibold text-sm"><ArrowLeft className="w-4 h-4 mr-1 inline" />{t('visitor.categories.previous')}</Link>}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="rounded-2xl px-6 py-10 sm:px-8" style={{ backgroundColor: `${category.couleur}14` }}>
        <div>
          <Link href="/maladies" className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--color-ms-500)] hover:text-emerald-700 mb-4">
            <ArrowLeft className="w-4 h-4" /> {t('visitor.categories.title')}
          </Link>
          <div className="flex items-center gap-3 mb-2">
            <CategoryIcon iconName={category.icone} categoryName={category.nom} size="md" />
            <h1 className="font-display font-semibold text-3xl tracking-tight text-[var(--color-ms-900)]">{category.nom}</h1>
          </div>
          <p className="text-[var(--color-ms-500)] max-w-2xl">{category.description}</p>
        </div>
      </div>

      <div className="py-8">
        <div className="flex items-center gap-2 mb-6 flex-wrap">
          <Filter className="w-4 h-4 text-[var(--color-ms-400)]" />
          <button
            onClick={() => setGravite('')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold ${!gravite ? 'bg-primary-500 text-white' : 'bg-primary-100 dark:bg-primary-700 text-primary-700 dark:text-sable'}`}
          >
            {t('common.all')}
          </button>
          {GRAVITES.map((g) => (
            <button
              key={g}
              onClick={() => setGravite(g)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold ${gravite === g ? 'bg-primary-500 text-white' : 'bg-primary-100 dark:bg-primary-700 text-primary-700 dark:text-sable'}`}
            >
              {sevLabel(g)}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <EmptyState title={t('visitor.categories.diseasesEmptyTitle')} description={t('visitor.categories.diseasesEmptyDesc')} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((m: any) => <MaladieCard key={m.id} maladie={m} />)}
          </div>
        )}
      </div>
    </div>
  )
}
