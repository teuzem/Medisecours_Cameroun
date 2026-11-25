'use client'

/** Annuaire des médias de toutes les discussions : Médias, Docs et Liens. */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Check, ChevronDown, Download, ExternalLink, Link2, ListFilter,
  Loader2, Search, X,
} from 'lucide-react'
import UserAvatar from './UserAvatar'
import styles from './MediaLibraryModal.module.css'

type Tab = 'medias' | 'docs' | 'liens'
type Library = {
  medias: any[]
  documents: any[]
  links: any[]
  counts: { medias: number; documents: number; links: number }
}

const EMPTY: Library = { medias: [], documents: [], links: [], counts: { medias: 0, documents: 0, links: 0 } }

export default function MediaLibraryModal({ onClose, load }: { onClose: () => void; load: () => Promise<Library> }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('medias')
  const [data, setData] = useState<Library>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const [expanded, setExpanded] = useState<number[]>([])
  const [lightbox, setLightbox] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void load().then((r) => { if (alive) setData(r) }).catch(() => { if (alive) setData(EMPTY) }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [load])

  const dayLabel = useCallback((iso?: string) => {
    if (!iso) return ''
    const d = new Date(iso)
    const today = new Date()
    const yesterday = new Date(today)
    yesterday.setDate(today.getDate() - 1)
    if (d.toDateString() === today.toDateString()) return t('messaging.today', "Aujourd'hui")
    if (d.toDateString() === yesterday.toDateString()) return t('messaging.yesterday', 'Hier')
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
  }, [t])

  const timeLabel = useCallback((iso?: string) => {
    if (!iso) return ''
    return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  }, [])

  const items = tab === 'medias' ? data.medias : tab === 'docs' ? data.documents : data.links

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((it) => [it.name, it.caption, it.message, it.url, it.expediteur?.nom, it.expediteur?.prenom]
      .some((v) => typeof v === 'string' && v.toLowerCase().includes(q)))
  }, [items, query])

  const groups = useMemo(() => {
    const map = new Map<string, any[]>()
    for (const it of filtered) {
      const key = dayLabel(it.createdAt)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(it)
    }
    return Array.from(map.entries())
  }, [filtered, dayLabel])

  const title = tab === 'medias'
    ? t('messaging.mediaTabTitle', 'Médias de toutes les discussions')
    : tab === 'docs'
      ? t('messaging.docsTabTitle', 'Documents de toutes les discussions')
      : t('messaging.linksTabTitle', 'Liens de toutes les discussions')

  const toggle = (id: number) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id])
  const allSelected = filtered.length > 0 && filtered.every((it) => selected.includes(it.id))

  const sender = (it: any) => (
    <div className={styles.sender}>
      <UserAvatar user={it.expediteur} size={28} />
      <div>
        <div className={styles.senderName}>{[it.expediteur?.prenom, it.expediteur?.nom].filter(Boolean).join(' ') || t('messaging.unknown', 'Inconnu')}</div>
        <div className={styles.senderDate}>{dayLabel(it.createdAt)} · {timeLabel(it.createdAt)}</div>
      </div>
    </div>
  )

  const ext = (name?: string) => (name?.split('.').pop() || 'DOC').toUpperCase().slice(0, 4)
  const extColor = (e: string) => {
    if (e.includes('PDF')) return '#d64545'
    if (['DOC', 'DOCX'].includes(e)) return '#4a7bd6'
    if (['XLS', 'XLSX', 'CSV'].includes(e)) return '#2e8b57'
    if (['ZIP', 'RAR', 'EXE'].includes(e)) return '#7a7a7a'
    return '#54656f'
  }

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label={t('messaging.mediaLibrary', 'Médias')} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.headTitle}>
            <h2>{t('messaging.mediaLibrary', 'Médias')}</h2>
            <p>{title}</p>
          </div>
          <div className={styles.tabs} role="tablist">
            <button role="tab" aria-selected={tab === 'medias'} className={tab === 'medias' ? styles.tabActive : ''} onClick={() => { setTab('medias'); setQuery('') }}>
              {t('messaging.mediasTab', 'Médias')}
            </button>
            <button role="tab" aria-selected={tab === 'docs'} className={tab === 'docs' ? styles.tabActive : ''} onClick={() => { setTab('docs'); setQuery('') }}>
              {t('messaging.docsTab', 'Docs')}
            </button>
            <button role="tab" aria-selected={tab === 'liens'} className={tab === 'liens' ? styles.tabActive : ''} onClick={() => { setTab('liens'); setQuery('') }}>
              {t('messaging.linksTab', 'Liens')}
            </button>
          </div>
          <div className={styles.tools}>
            {showSearch && <input autoFocus className={styles.search} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('messaging.searchMediaLibrary', 'Rechercher')} />}
            <button title={t('messaging.search', 'Rechercher')} onClick={() => setShowSearch((v) => !v)}><Search size={20} /></button>
            <button title={t('messaging.filter', 'Filtrer')} onClick={() => setSelectionMode((v) => !v)}><ListFilter size={20} /></button>
            <button title={t('messaging.select', 'Sélectionner')} className={selectionMode ? styles.toolActive : ''} onClick={() => setSelectionMode((v) => !v)}>
              <span className={styles.checkbox}>{selected.length > 0 && <Check size={13} />}</span>
              {selected.length > 0 && <span className={styles.toolBadge}>{selected.length}</span>}
            </button>
            <button title={t('messaging.close', 'Fermer')} onClick={onClose}><X size={22} /></button>
          </div>
        </div>

        <div className={styles.body}>
          {loading && <div className={styles.loading}><Loader2 size={22} className={styles.spin} /> {t('messaging.loading', 'Chargement…')}</div>}

          {!loading && filtered.length === 0 && (
            <div className={styles.empty}>{t('messaging.noMedia', 'Aucun élément partagé pour le moment.')}</div>
          )}

          {!loading && tab === 'medias' && filtered.length > 0 && (
            <div className={styles.grid}>
              {filtered.map((it) => (
                <button key={it.id} className={styles.mediaCell} onClick={() => setLightbox(it.url)} title={it.name || ''}>
                  <img src={it.url} alt={it.name || ''} loading="lazy" />
                  <span className={styles.mediaSender}>@{it.expediteur?.prenom || t('messaging.unknown', 'Inconnu')}</span>
                  {selectionMode && <span className={styles.cellCheck} onClick={(e) => { e.stopPropagation(); toggle(it.id) }}>{selected.includes(it.id) && <Check size={14} />}</span>}
                </button>
              ))}
            </div>
          )}

          {!loading && tab === 'docs' && groups.map(([label, rows]) => (
            <section key={label}>
              <div className={styles.groupLabel}>{label === t('messaging.today', "Aujourd'hui") || label === t('messaging.yesterday', 'Hier') ? label : `${t('messaging.yesterday', 'Hier')} · ${label}`}</div>
              <div className={styles.tableHead}>
                <span>{t('messaging.document', 'Document')}</span>
                <span>{t('messaging.caption', 'Légende')}</span>
                <span>{t('messaging.sentBy', 'Envoyé par')}</span>
                <span />
              </div>
              {rows.map((it) => {
                const e = ext(it.name)
                return (
                  <div className={styles.tableRow} key={it.id}>
                    <div className={styles.docName}>
                      <span className={styles.fileIcon} style={{ color: extColor(e), background: `${extColor(e)}18` }}>{e}</span>
                      <div><strong>{it.name}</strong><small>{it.size ? `${Math.round(it.size / 1024)} Ko` : ''} · {e}</small></div>
                    </div>
                    <div className={styles.muted}>{t('messaging.noCaption', 'Aucune légende')}</div>
                    {sender(it)}
                    <div className={styles.rowActions}>
                      <a href={it.url} download title={t('messaging.download', 'Télécharger')} onClick={(e) => e.stopPropagation()}><Download size={18} /></a>
                      <button onClick={() => setExpanded((s) => s.includes(it.id) ? s.filter((x) => x !== it.id) : [...s, it.id])}><ChevronDown size={18} /></button>
                    </div>
                    {expanded.includes(it.id) && <div className={styles.rowDetail}>{it.caption || t('messaging.noCaption', 'Aucune légende')} · {it.conversationTitre}</div>}
                  </div>
                )
              })}
            </section>
          ))}

          {!loading && tab === 'liens' && groups.map(([label, rows]) => (
            <section key={label}>
              <div className={styles.groupLabel}>{label}</div>
              <div className={styles.linkHead}>
                <span>{t('messaging.link', 'Lien')}</span>
                <span>{t('messaging.message', 'Message')}</span>
                <span>{t('messaging.sentBy', 'Envoyé par')}</span>
                <span />
              </div>
              {rows.map((it) => {
                let domain = ''
                try { domain = new URL(it.url).hostname } catch { domain = it.url?.slice(0, 40) ?? '' }
                return (
                  <div className={styles.linkRow} key={it.id}>
                    <div className={styles.linkName}>
                      <span className={styles.linkIcon}><Link2 size={20} /></span>
                      <div><strong>{it.url}</strong><small>{domain}</small></div>
                    </div>
                    <div className={styles.muted}>{it.message?.slice(0, 80)}</div>
                    {sender(it)}
                    <div className={styles.rowActions}>
                      <a href={it.url} target="_blank" rel="noreferrer" title={t('messaging.openLink', 'Ouvrir')}><ExternalLink size={18} /></a>
                      <button onClick={() => setExpanded((s) => s.includes(it.id) ? s.filter((x) => x !== it.id) : [...s, it.id])}><ChevronDown size={18} /></button>
                    </div>
                    {expanded.includes(it.id) && <div className={styles.rowDetail}>{it.message}</div>}
                  </div>
                )
              })}
            </section>
          ))}
        </div>
      </div>

      {lightbox && (
        <div className={styles.lightbox} onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" />
          <button onClick={() => setLightbox(null)}><X size={26} /></button>
        </div>
      )}
    </div>
  )
}
