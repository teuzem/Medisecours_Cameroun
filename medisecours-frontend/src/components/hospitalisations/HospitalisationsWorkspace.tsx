'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from 'react-i18next'
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import { useToast } from '@/components/ui/Toast'
import { usePersonnelMoi } from '@/hooks/useTypePersonnel'
import api from '@/api/axios'
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  BedDouble,
  CalendarClock,
  ClipboardList,
  FileCheck2,
  HeartPulse,
  Pencil,
  Search,
  SlidersHorizontal,
  UserRound,
  X,
} from 'lucide-react'
import { AdmissionModal, ArchiveModal, DischargeModal, LoanModal, TransferModal } from './HospitalisationForms'
import HospitalisationConfigPanel from './HospitalisationConfigPanel'
import styles from './HospitalisationsWorkspace.module.css'
import { EMPTY_FILTERS, type DashboardData, type Filters, type Hospitalisation, type Scope } from './types'

type Props = {
  scope: Scope
  backHref?: string
  heading?: string
  subheading?: string
}

type Detail = { sejour: Hospitalisation; evenements: Array<{ id: number; type: string; description: string; auteur: string; createdAt: string }>; prets: Array<{ id: number; emprunteurNom: string; statut: string; dateSortie: string; dateRetour?: string | null }> }

const STATUT_TONES: Record<string, string> = {
  ADMIS: styles.pillMint,
  HOSPITALISE: styles.pillMint,
  SORTIE_PREVUE: styles.pillAmber,
  EN_ATTENTE: styles.pillAmber,
  SORTI: styles.pillSlate,
  DECES: styles.pillRed,
  CONTRE_AVIS: styles.pillRed,
  ANNULE: styles.pillSlate,
  TRANSFERE: styles.pillAmber,
}

function formatDate(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('fr-CM', { dateStyle: 'short', timeStyle: 'short' }).format(date)
}

function money(value?: number | null, currency = 'XAF'): string {
  return new Intl.NumberFormat('fr-CM', { maximumFractionDigits: 0 }).format(value ?? 0) + ' ' + currency
}

export default function HospitalisationsWorkspace({ scope, backHref, heading, subheading }: Props) {
  const { t } = useTranslation()
  const toast = useToast()
  const apiBase = scope === 'admin' ? '/api/admin/hospitalisations' : '/api/hospitalisation'
  const [tab, setTab] = useState<'suivi' | 'configuration' | 'archives'>('suivi')
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [modal, setModal] = useState<'admission' | 'transfer' | 'discharge' | 'archive' | 'loan' | null>(null)
  const [services, setServices] = useState<Array<{ id: number; nom: string; total?: number }>>([])
  const [busy, setBusy] = useState(false)

  const personnelType = usePersonnelMoi(scope === 'personnel')?.typePersonnel ?? null
  const canEdit = scope !== 'personnel' || personnelType === 'ARCHIVISTE'

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(filters.q.trim()), 250)
    return () => clearTimeout(timer)
  }, [filters.q])

  const queryString = useMemo(() => {
    const params = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => {
      if (key === 'q') return
      if (value) params.set(key, value)
    })
    if (debouncedQuery) params.set('q', debouncedQuery)
    params.set('page', String(page))
    params.set('itemsPerPage', '25')
    return params.toString()
  }, [filters, debouncedQuery, page])

  const listKey = `${apiBase}/sejours?${queryString}`
  const { data: list, error: listError, isLoading, mutate: reloadList } = useSWR<{ items: Hospitalisation[]; totalItems: number; totalPages: number }>(listKey, fetcher)
  const { data: dashboard, mutate: reloadDashboard } = useSWR<DashboardData>(`${apiBase}/tableau`, fetcher)
  const { data: configData, mutate: reloadConfig } = useSWR<{ config: DashboardData['config']; services: NonNullable<DashboardData['services']> }>(
    tab === 'configuration' ? `${apiBase}/config` : null,
    fetcher,
  )
  const { data: detail, mutate: reloadDetail } = useSWR<Detail>(
    selectedId !== null ? `${apiBase}/sejours/${selectedId}` : null,
    fetcher,
  )
  const { data: quick } = useSWR<{ items: Hospitalisation[] }>(
    filters.q.trim().length >= 2 ? `${apiBase}/recherche?q=${encodeURIComponent(filters.q.trim())}&limit=10` : null,
    fetcher,
  )

  useEffect(() => {
    if (scope !== 'admin') return
    void api.get(`${apiBase}/etablissements`).then((response) => setServices(response.data?.items ?? [])).catch(() => setServices([]))
  }, [apiBase, scope])

  const notify = useCallback((message: string, kind: 'success' | 'error' = 'success') => {
    if (kind === 'error') toast.error(message)
    else toast.success(message)
  }, [toast])

  const reload = useCallback(() => {
    void reloadList()
    void reloadDashboard()
    void reloadConfig()
    if (selectedId !== null) void reloadDetail()
  }, [reloadList, reloadDashboard, reloadConfig, reloadDetail, selectedId])

  const submit = async (url: string, payload: Record<string, unknown>, messageKey: string, method: 'post' | 'put' = 'post') => {
    setBusy(true)
    try {
      await api[method](url, payload)
      notify(t(`hospitalisations.messages.${messageKey}`))
      setModal(null)
      reload()
    } catch {
      notify(t('hospitalisations.messages.error'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const updateFilter = (key: keyof Filters, value: string) => {
    setFilters((previous) => ({ ...previous, [key]: value }))
    setPage(1)
  }

  const counters = dashboard?.counters ?? dashboard?.global ?? {}
  const beds = dashboard?.beds ?? {}
  const tree = configData?.services ?? dashboard?.services ?? []
  const activeStay = detail?.sejour ?? null
  const archiveItems = (list?.items ?? []).filter((item) => item.archiveStatut && item.archiveStatut !== 'COURS')

  return (
    <div className={styles.wrap}>
      {backHref && (
        <Link href={backHref} className={styles.backLink}><ArrowLeft size={15} aria-hidden="true" />{t('hospitalisations.page.back')}</Link>
      )}

      <div className={styles.head}>
        <div>
          <h1 className={styles.headTitle}>{heading ?? t(scope === 'admin' ? 'hospitalisations.page.adminTitle' : 'hospitalisations.page.title')}</h1>
          <p className={styles.headSub}>{subheading ?? t(scope === 'admin' ? 'hospitalisations.page.adminSubtitle' : 'hospitalisations.page.subtitle')}</p>
        </div>
        <div className={styles.headActions}>
          {scope !== 'admin' && tab === 'suivi' && (
            <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => setModal('admission')} disabled={!canEdit}>
              <HeartPulse size={15} aria-hidden="true" />{t('hospitalisations.actions.new')}
            </button>
          )}
        </div>
      </div>

      <div className={styles.tabs}>
        <button type="button" className={`${styles.tab}${tab === 'suivi' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('suivi')}>{t('hospitalisations.tabs.suivi')}</button>
        {scope !== 'admin' && (
          <button type="button" className={`${styles.tab}${tab === 'configuration' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('configuration')}>{t('hospitalisations.tabs.configuration')}</button>
        )}
        <button type="button" className={`${styles.tab}${tab === 'archives' ? ` ${styles.tabActive}` : ''}`} onClick={() => setTab('archives')}>{t('hospitalisations.tabs.archives')}</button>
      </div>

      {tab === 'configuration' ? (
        <HospitalisationConfigPanel
          apiBase={apiBase}
          config={configData?.config ?? null}
          services={tree}
          canEdit={canEdit}
          onChanged={reload}
          notify={notify}
        />
      ) : (
        <>
          <div className={styles.stats}>
            <div className={styles.stat}><span className={styles.statLabel}>{t('hospitalisations.stats.actifs')}</span><span className={`${styles.statValue} ${styles.statMint}`}>{counters.actifs ?? 0}</span></div>
            <div className={styles.stat}><span className={styles.statLabel}>{t('hospitalisations.stats.enAttente')}</span><span className={styles.statValue}>{counters.enAttente ?? 0}</span></div>
            <div className={styles.stat}><span className={styles.statLabel}>{t('hospitalisations.stats.sorties')}</span><span className={styles.statValue}>{counters.sorties ?? 0}</span></div>
            {beds.total !== undefined && <div className={styles.stat}><span className={styles.statLabel}>{t('hospitalisations.stats.litsLibres')}</span><span className={`${styles.statValue} ${styles.statMint}`}>{beds.libres ?? 0}</span></div>}
            {beds.total !== undefined && <div className={styles.stat}><span className={styles.statLabel}>{t('hospitalisations.stats.litsOccupes')}</span><span className={styles.statValue}>{beds.occupes ?? 0}</span></div>}
            <div className={styles.stat}><span className={styles.statLabel}>{t('hospitalisations.stats.gardeMalade')}</span><span className={styles.statValue}>{counters.gardeMalade ?? 0}</span></div>
            <div className={styles.stat}><span className={styles.statLabel}>{t('hospitalisations.stats.soldeOuvert')}</span><span className={`${styles.statValue} ${styles.statRed}`}>{counters.soldeOuvert ?? 0}</span></div>
          </div>

          <div className={styles.toolbar}>
            <div className={styles.searchRow}>
              <div className={styles.searchBox}>
                <Search className={styles.searchIcon} size={16} aria-hidden="true" />
                <input
                  className={styles.input}
                  value={filters.q}
                  onChange={(event) => updateFilter('q', event.target.value)}
                  placeholder={t('hospitalisations.search.placeholder')}
                  aria-label={t('hospitalisations.search.instant')}
                />
                {filters.q.trim().length >= 2 && quick?.items && quick.items.length > 0 && (
                  <div className={styles.suggestions}>
                    {quick.items.map((item) => (
                      <button type="button" key={item.id} className={styles.suggestion} onClick={() => setSelectedId(item.id)}>
                        <span>
                          <span className={styles.suggestionName}>{item.patientNom || item.numero}</span>
                          <span className={styles.suggestionMeta}> · {item.numero} · {item.serviceNom ?? ''}</span>
                        </span>
                        <span className={styles.suggestionMeta}>{formatDate(item.dateAdmission)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => { setFilters(EMPTY_FILTERS); setPage(1) }}>
                <SlidersHorizontal size={15} aria-hidden="true" />{t('hospitalisations.filters.reset')}
              </button>
            </div>
            <div className={styles.filtersRow}>
              <label className={styles.filterField}>
                <span className={styles.filterLabel}>{t('hospitalisations.filters.statut')}</span>
                <select className={styles.select} value={filters.statut} onChange={(event) => updateFilter('statut', event.target.value)}>
                  <option value="">{t('hospitalisations.filters.all')}</option>
                  {Object.keys(STATUT_TONES).map((value) => <option key={value} value={value}>{t(`hospitalisations.status.${value}`)}</option>)}
                </select>
              </label>
              <label className={styles.filterField}>
                <span className={styles.filterLabel}>{t('hospitalisations.filters.service')}</span>
                <select className={styles.select} value={filters.service} onChange={(event) => updateFilter('service', event.target.value)}>
                  <option value="">{t('hospitalisations.filters.all')}</option>
                  {tree.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
                </select>
              </label>
              <label className={styles.filterField}>
                <span className={styles.filterLabel}>{t('hospitalisations.filters.modeEntree')}</span>
                <select className={styles.select} value={filters.modeEntree} onChange={(event) => updateFilter('modeEntree', event.target.value)}>
                  <option value="">{t('hospitalisations.filters.all')}</option>
                  {['PROGRAMME', 'CONSULTATION', 'URGENCE', 'TRANSFERT', 'NAISSANCE'].map((value) => <option key={value} value={value}>{t(`hospitalisations.modes.${value}`)}</option>)}
                </select>
              </label>
              <label className={styles.filterField}>
                <span className={styles.filterLabel}>{t('hospitalisations.filters.typeSortie')}</span>
                <select className={styles.select} value={filters.typeSortie} onChange={(event) => updateFilter('typeSortie', event.target.value)}>
                  <option value="">{t('hospitalisations.filters.all')}</option>
                  {['GUERISON', 'AMELIORE', 'STATIONNAIRE', 'TRANSFERT', 'DECES', 'CONTRE_AVIS', 'DEPART', 'DOMICILE_ACCOMPAGNE'].map((value) => <option key={value} value={value}>{t(`hospitalisations.sorties.${value}`)}</option>)}
                </select>
              </label>
              <label className={styles.filterField}>
                <span className={styles.filterLabel}>{t('hospitalisations.filters.gardeMalade')}</span>
                <select className={styles.select} value={filters.gardeMalade} onChange={(event) => updateFilter('gardeMalade', event.target.value)}>
                  <option value="">{t('hospitalisations.filters.all')}</option>
                  <option value="oui">{t('hospitalisations.filters.yes')}</option>
                  <option value="non">{t('hospitalisations.filters.no')}</option>
                </select>
              </label>
              <label className={styles.filterField}>
                <span className={styles.filterLabel}>{t('hospitalisations.filters.dateFrom')}</span>
                <input className={styles.input} type="date" value={filters.dateFrom} onChange={(event) => updateFilter('dateFrom', event.target.value)} />
              </label>
              <label className={styles.filterField}>
                <span className={styles.filterLabel}>{t('hospitalisations.filters.dateTo')}</span>
                <input className={styles.input} type="date" value={filters.dateTo} onChange={(event) => updateFilter('dateTo', event.target.value)} />
              </label>
              {scope === 'admin' && (
                <label className={styles.filterField}>
                  <span className={styles.filterLabel}>{t('hospitalisations.filters.centre')}</span>
                  <select className={styles.select} value={filters.centre} onChange={(event) => updateFilter('centre', event.target.value)}>
                    <option value="">{t('hospitalisations.filters.all')}</option>
                    {services.map((item) => <option key={String(item.id)} value={String(item.id)}>{item.nom}</option>)}
                  </select>
                </label>
              )}
            </div>
          </div>

          {listError && <div className={styles.error}>{t('hospitalisations.messages.error')}</div>}

          <div className={styles.card}>
            {isLoading ? (
              <div className={styles.loading}>{t('hospitalisations.table.loading')}</div>
            ) : (tab === 'archives' ? archiveItems : (list?.items ?? [])).length === 0 ? (
              <div className={styles.empty}>{filters.q ? t('hospitalisations.search.noResults') : t('hospitalisations.table.empty')}</div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{t('hospitalisations.table.numero')}</th>
                      <th>{t('hospitalisations.table.patient')}</th>
                      {scope === 'admin' && <th>{t('hospitalisations.filters.centre')}</th>}
                      <th>{t('hospitalisations.table.service')}</th>
                      <th>{t('hospitalisations.table.chambre')}</th>
                      <th>{t('hospitalisations.table.entree')}</th>
                      <th>{t('hospitalisations.table.statut')}</th>
                      <th>{t('hospitalisations.table.solde')}</th>
                      <th>{t('hospitalisations.table.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(tab === 'archives' ? archiveItems : (list?.items ?? [])).map((item) => (
                      <tr key={item.id}>
                        <td className={styles.mono}>{item.numero}</td>
                        <td><span className={styles.strong}>{item.patientNom || ''}</span>{item.patientTelephone ? <span className={styles.muted}> · {item.patientTelephone}</span> : null}</td>
                        {scope === 'admin' && <td className={styles.muted}>{item.centreNom ?? ''}</td>}
                        <td>{item.serviceNom ?? ''}{item.litNumero ? <span className={styles.muted}> · {t('hospitalisations.table.lit')} {item.litNumero}</span> : null}</td>
                        <td className={styles.num}>{item.chambreNumero ?? ''}</td>
                        <td className={styles.muted}>{formatDate(item.dateAdmission)}</td>
                        <td><span className={`${styles.pill} ${STATUT_TONES[item.statut] ?? styles.pillSlate}`}>{t(`hospitalisations.status.${item.statut}`)}</span></td>
                        <td className={styles.num}>{money(item.solde, item.devise)}</td>
                        <td>
                          <div className={styles.rowActions}>
                            <button type="button" className={styles.iconBtn} title={t('hospitalisations.detail.title')} onClick={() => setSelectedId(item.id)}><ClipboardList size={14} aria-hidden="true" /></button>
                            {scope !== 'admin' && canEdit && (
                              <>
                                <button type="button" className={styles.iconBtn} title={t('hospitalisations.actions.transfer')} onClick={() => { setSelectedId(item.id); setModal('transfer') }}><ArrowLeftRight size={14} aria-hidden="true" /></button>
                                <button type="button" className={styles.iconBtn} title={t('hospitalisations.actions.discharge')} onClick={() => { setSelectedId(item.id); setModal('discharge') }}><FileCheck2 size={14} aria-hidden="true" /></button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(list?.totalPages ?? 0) > 1 && tab !== 'archives' && (
              <div className={styles.pager}>
                <span>{t('hospitalisations.table.page', { page, total: list?.totalPages ?? 1 })}</span>
                <div className={styles.pagerButtons}>
                  <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{t('hospitalisations.table.previous')}</button>
                  <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} disabled={page >= (list?.totalPages ?? 1)} onClick={() => setPage((value) => value + 1)}>{t('hospitalisations.table.next')}</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {selectedId !== null && (
        <div className={styles.backdrop} onClick={() => { setSelectedId(null); setModal(null) }}>
          <div className={styles.drawer} role="dialog" aria-modal="true" aria-label={t('hospitalisations.detail.title')} onClick={(event) => event.stopPropagation()}>
            <div className={styles.drawerHead}>
              <div>
                <h2 className={styles.drawerTitle}>{t('hospitalisations.detail.title')}</h2>
                <p className={styles.drawerMeta}>{activeStay ? `${activeStay.numero} · ${activeStay.patientNom}` : ''}</p>
              </div>
              <button type="button" className={styles.iconBtn} onClick={() => { setSelectedId(null); setModal(null) }} aria-label={t('hospitalisations.detail.close')}><X size={16} aria-hidden="true" /></button>
            </div>

            {activeStay && (
              <>
                <section className={styles.section}>
                  <h3 className={styles.sectionTitle}><UserRound size={15} aria-hidden="true" />{t('hospitalisations.detail.identity')}</h3>
                  <div className={styles.grid}>
                    <div><span className={styles.label}>{t('hospitalisations.table.patient')}</span><div className={styles.value}>{activeStay.patientNom || ''}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.detail.stay')}</span><div className={styles.value}>{activeStay.numero}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.detail.location')}</span><div className={styles.value}>{activeStay.serviceNom ?? ''} · {t('hospitalisations.table.chambre')} {activeStay.chambreNumero ?? ''} · {t('hospitalisations.table.lit')} {activeStay.litNumero ?? ''}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.form.dateAdmission')}</span><div className={styles.value}>{formatDate(activeStay.dateAdmission)}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.form.diagnostic')}</span><div className={styles.value}>{activeStay.diagnosticPrincipal ?? activeStay.diagnosticEntree ?? ''}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.table.statut')}</span><div className={styles.value}>{t(`hospitalisations.status.${activeStay.statut}`)}</div></div>
                  </div>
                </section>

                <section className={styles.section}>
                  <h3 className={styles.sectionTitle}><HeartPulse size={15} aria-hidden="true" />{t('hospitalisations.detail.caregiver')}</h3>
                  <div className={styles.grid}>
                    <div><span className={styles.label}>{t('hospitalisations.form.gardeMaladeNom')}</span><div className={styles.value}>{activeStay.gardeMaladeNom ?? (activeStay.gardeMaladePresent ? t('hospitalisations.filters.yes') : t('hospitalisations.filters.no'))}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.form.gardeMaladeLien')}</span><div className={styles.value}>{activeStay.gardeMaladeLien ?? ''}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.form.gardeMaladeTelephone')}</span><div className={styles.value}>{activeStay.gardeMaladeTelephone ?? ''}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.form.gardeMaladePresence')}</span><div className={styles.value}>{activeStay.gardeMaladePresence}</div></div>
                  </div>
                </section>

                <section className={styles.section}>
                  <h3 className={styles.sectionTitle}><CalendarClock size={15} aria-hidden="true" />{t('hospitalisations.detail.billing')}</h3>
                  <div className={styles.grid}>
                    <div><span className={styles.label}>{t('hospitalisations.form.avance')}</span><div className={styles.value}>{money(activeStay.avance, activeStay.devise)}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.form.montantTotal')}</span><div className={styles.value}>{money(activeStay.montantTotal, activeStay.devise)}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.table.solde')}</span><div className={styles.value}>{money(activeStay.solde, activeStay.devise)}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.detail.exit')}</span><div className={styles.value}>{activeStay.typeSortie ? t(`hospitalisations.sorties.${activeStay.typeSortie}`) : ''}</div></div>
                    {activeStay.bulletinNumero && <div><span className={styles.label}>{t('hospitalisations.form.quittance')}</span><div className={styles.value}>{activeStay.bulletinNumero}</div></div>}
                  </div>
                </section>

                <section className={styles.section}>
                  <h3 className={styles.sectionTitle}><Archive size={15} aria-hidden="true" />{t('hospitalisations.detail.archive')}</h3>
                  <div className={styles.grid}>
                    <div><span className={styles.label}>{t('hospitalisations.form.cote')}</span><div className={styles.value}>{activeStay.archiveCote ?? ''}</div></div>
                    <div><span className={styles.label}>{t('hospitalisations.filters.archiveStatut')}</span><div className={styles.value}>{activeStay.archiveStatut ?? 'COURS'}</div></div>
                  </div>
                  {scope !== 'admin' && canEdit && (
                    <div className={styles.headActions} style={{ marginTop: 10 }}>
                      {activeStay.archiveStatut === 'ARCHIVE' && <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => setModal('loan')}>{t('hospitalisations.actions.loan')}</button>}
                      {activeStay.archiveStatut === 'PRETE' && <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => void submit(`${apiBase}/prets/${detail?.prets?.[0]?.id}/restitution`, {}, 'loanReturned')}>{t('hospitalisations.actions.return')}</button>}
                      {activeStay.archiveStatut !== 'ARCHIVE' && activeStay.archiveStatut !== 'PRETE' && <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => setModal('archive')}>{t('hospitalisations.actions.archive')}</button>}
                    </div>
                  )}
                </section>

                <section className={styles.section}>
                  <h3 className={styles.sectionTitle}><ClipboardList size={15} aria-hidden="true" />{t('hospitalisations.detail.history')}</h3>
                  {(detail?.evenements?.length ?? 0) === 0 ? <p className={styles.help}>{t('hospitalisations.detail.noHistory')}</p> : (
                    <ul className={styles.list}>
                      {detail?.evenements?.map((event) => (
                        <li key={event.id} className={styles.listItem}>
                          <div className={styles.listHead}><span>{event.description}</span><span className={styles.muted}>{formatDate(event.createdAt)}</span></div>
                          <div className={styles.listMeta}>{event.auteur}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className={styles.section}>
                  <h3 className={styles.sectionTitle}><FileCheck2 size={15} aria-hidden="true" />{t('hospitalisations.detail.loans')}</h3>
                  {(detail?.prets?.length ?? 0) === 0 ? <p className={styles.help}>{t('hospitalisations.detail.noLoans')}</p> : (
                    <ul className={styles.list}>
                      {detail?.prets?.map((loan) => (
                        <li key={loan.id} className={styles.listItem}>
                          <div className={styles.listHead}><span>{loan.emprunteurNom}</span><span className={styles.muted}>{loan.statut}</span></div>
                          <div className={styles.listMeta}>{formatDate(loan.dateSortie)}{loan.dateRetour ? ` · ${formatDate(loan.dateRetour)}` : ''}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {scope !== 'admin' && canEdit && (
                  <div className={styles.headActions} style={{ marginTop: 18 }}>
                    <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => setModal('transfer')}><ArrowLeftRight size={14} aria-hidden="true" />{t('hospitalisations.actions.transfer')}</button>
                    <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => setModal('discharge')}><FileCheck2 size={14} aria-hidden="true" />{t('hospitalisations.actions.discharge')}</button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <AdmissionModal
        open={modal === 'admission'}
        onClose={() => setModal(null)}
        onSubmit={(payload) => submit(`${apiBase}/sejours`, payload, 'created')}
        services={tree}
      />
      <TransferModal
        key={`transfer-${selectedId ?? 'none'}`}
        open={modal === 'transfer'}
        onClose={() => setModal(null)}
        onSubmit={(payload) => submit(`${apiBase}/sejours/${selectedId}/transfert`, payload, 'transferred', 'post')}
        services={tree}
        stay={activeStay}
      />
      <DischargeModal
        open={modal === 'discharge'}
        onClose={() => setModal(null)}
        onSubmit={(payload) => submit(`${apiBase}/sejours/${selectedId}/sortie`, payload, 'discharged')}
        services={tree}
        stay={activeStay}
      />
      <ArchiveModal
        open={modal === 'archive'}
        onClose={() => setModal(null)}
        onSubmit={(payload) => submit(`${apiBase}/sejours/${selectedId}/archiver`, payload, 'archived')}
        services={tree}
        stay={activeStay}
      />
      <LoanModal
        open={modal === 'loan'}
        onClose={() => setModal(null)}
        onSubmit={(payload) => submit(`${apiBase}/sejours/${selectedId}/pret`, payload, 'loanCreated')}
        services={tree}
        stay={activeStay}
      />
      {busy && <div className={styles.loading}>{t('hospitalisations.table.loading')}</div>}
    </div>
  )
}
