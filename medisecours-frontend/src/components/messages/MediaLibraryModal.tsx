'use client'

/** Annuaire des médias de toutes les discussions : Médias, Docs et Liens. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Check, ChevronDown, ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Link2, ListFilter,
  Loader2, Search, Star, Trash2, X,
} from 'lucide-react'
import api from '@/api/axios'
import UserAvatar from './UserAvatar'
import { renderDocumentPreview } from './documentPreview'
import styles from './MediaLibraryModal.module.css'

type Tab = 'medias' | 'docs' | 'liens'
type SenderFilter = 'all' | 'me' | 'others'
type Sort = 'recent' | 'old' | 'volume'
type Library = {
  medias: any[]
  documents: any[]
  links: any[]
  counts: { medias: number; documents: number; links: number }
}

const EMPTY: Library = { medias: [], documents: [], links: [], counts: { medias: 0, documents: 0, links: 0 } }

export default function MediaLibraryModal({ onClose, load, meId, conversationId = null, onToggleImportant, onChanged, onOpenInConversation }: {
  onClose: () => void
  load: () => Promise<Library>
  meId: string
  /** Si fourni, bibliothèque limitée à cette conversation (depuis Infos du contact). */
  conversationId?: number | null
  onToggleImportant?: (ids: number[]) => void
  onChanged?: () => void
  /** Ouvre l’image hors galerie dans GalleryViewer (icône « message »). */
  onOpenInConversation?: (item: { messageId: number; index: number; conversationId: number }) => void
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('medias')
  const [data, setData] = useState<Library>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [showFilter, setShowFilter] = useState(false)
  const [senderFilter, setSenderFilter] = useState<SenderFilter>('all')
  const [sort, setSort] = useState<Sort>('recent')
  const [selectionMode, setSelectionMode] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const [expanded, setExpanded] = useState<number[]>([])
  // Aperçu de média avec navigation réelle dans TOUTE la liste (flèches,
  // clavier), pas une simple image figée.
  const [lightbox, setLightbox] = useState<{ list: any[]; index: number } | null>(null)
  // Visionneuse de documents : tous les types (PDF, images, vidéos, audio,
  // DOCX, XLSX, CSV, TXT, PPTX, ODT, ZIP, RAR, 7z…) via le moteur d’aperçu.
  const [docViewer, setDocViewer] = useState<any | null>(null)

  useEffect(() => {
    let alive = true
    void load().then((r) => { if (alive) setData(r) }).catch(() => { if (alive) setData(EMPTY) }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [load])

  // Lightbox : Échap ferme, flèches gauche/droite naviguent réellement.
  useEffect(() => {
    if (!lightbox) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null)
      else if (e.key === 'ArrowLeft') setLightbox((lb) => (lb && lb.index > 0 ? { ...lb, index: lb.index - 1 } : lb))
      else if (e.key === 'ArrowRight') setLightbox((lb) => (lb && lb.index < lb.list.length - 1 ? { ...lb, index: lb.index + 1 } : lb))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  const dayLabel = useCallback((iso?: string) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const today = new Date()
    const yesterday = new Date(today)
    yesterday.setDate(today.getDate() - 1)
    if (d.toDateString() === today.toDateString()) return t('messaging.today', "Aujourd'hui")
    if (d.toDateString() === yesterday.toDateString()) return t('messaging.yesterday', 'Hier')
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
  }, [t])

  const longDay = useCallback((iso?: string) => {
    const label = dayLabel(iso)
    if (!label || label === t('messaging.today', "Aujourd'hui") || label === t('messaging.yesterday', 'Hier')) return label
    return label
  }, [dayLabel, t])

  const timeLabel = useCallback((iso?: string) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(d)
  }, [])

  const baseItems = (tab === 'medias' ? data.medias : tab === 'docs' ? data.documents : data.links)
    .filter((it) => conversationId === null || Number(it.conversationId) === Number(conversationId))

  const items = useMemo(() => {
    let result = baseItems
    const q = query.trim().toLowerCase()
    if (q) {
      result = result.filter((it) => [it.name, it.caption, it.message, it.url, it.expediteur?.nom, it.expediteur?.prenom]
        .some((v) => typeof v === 'string' && v.toLowerCase().includes(q)))
    }
    if (senderFilter === 'me') result = result.filter((it) => String(it.expediteur?.id) === String(meId))
    if (senderFilter === 'others') result = result.filter((it) => String(it.expediteur?.id) !== String(meId))
    const copy = [...result]
    if (sort === 'old') copy.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    else if (sort === 'volume') copy.sort((a, b) => Number(b.size ?? 0) - Number(a.size ?? 0))
    else copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    return copy
  }, [baseItems, query, senderFilter, sort, meId])

  // Liste à plat des médias affichés : sert à la navigation du lightbox.
  const mediaItems = useMemo(() => (tab === 'medias' ? items : []), [tab, items])

  const groups = useMemo(() => {
    const map = new Map<string, any[]>()
    for (const it of items) {
      const key = dayLabel(it.createdAt)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(it)
    }
    return Array.from(map.entries())
  }, [items, dayLabel])

  const title = conversationId !== null
    ? t('messaging.mediaLinksDocuments', 'Médias, liens et documents')
    : tab === 'medias'
      ? t('messaging.mediaTabTitle', 'Médias de toutes les discussions')
      : tab === 'docs'
        ? t('messaging.docsTabTitle', 'Documents de toutes les discussions')
        : t('messaging.linksTabTitle', 'Liens de toutes les discussions')

  const deleteSelected = async () => {
    try {
      await Promise.all(selected.map((id) => api.delete(`/api/messages/${id}?mode=pour_moi`)))
      const refreshed = await load().catch(() => null)
      if (refreshed) setData(refreshed)
      setSelected([])
      setSelectionMode(false)
      onChanged?.()
    } catch { /* les autres éléments restent affichés pour réessayer */ }
  }

  const toggle = (id: number) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id])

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
  const sizeLabel = (size?: number) => {
    if (!size) return ''
    if (size >= 1024 * 1024) return `${(size / 1048576).toFixed(1)} Mo`
    if (size < 1024) return `${size} o`
    return `${Math.round(size / 1024)} Ko`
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
            <div className={styles.filterWrap}>
              <button title={t('messaging.filter', 'Filtrer')} className={showFilter ? styles.toolActive : ''} onClick={() => setShowFilter((v) => !v)}><ListFilter size={20} /></button>
              {showFilter && (
                <div className={styles.filterMenu} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.filterGroupTitle}>{t('messaging.sentBy', 'Envoyé par')}</div>
                  {([['all', t('messaging.all', 'Tous')], ['me', t('messaging.you', 'Vous')], ['others', t('messaging.others', 'Autres')]] as const).map(([key, label]) => (
                    <button key={key} className={styles.filterOption} onClick={() => setSenderFilter(key)}>
                      <span className={`${styles.radio} ${senderFilter === key ? styles.radioOn : ''}`} />{label}
                    </button>
                  ))}
                  <div className={styles.filterGroupTitle}>{t('messaging.sortBy', 'Trier par')}</div>
                  {([['recent', t('messaging.mostRecent', 'Les plus récents')], ['old', t('messaging.mostOld', 'Les plus anciens')], ['volume', t('messaging.largest', 'Les plus volumineux')]] as const).map(([key, label]) => (
                    <button key={key} className={styles.filterOption} onClick={() => setSort(key)}>
                      <span className={`${styles.radio} ${sort === key ? styles.radioOn : ''}`} />{label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {selectionMode ? (
              <button className={styles.cancelBtn} onClick={() => { setSelectionMode(false); setSelected([]) }}>{t('messaging.cancel', 'Annuler')}</button>
            ) : (
              <button title={t('messaging.select', 'Sélectionner')} onClick={() => setSelectionMode(true)}>
                <span className={styles.checkbox} />
              </button>
            )}
            <button title={t('messaging.close', 'Fermer')} onClick={onClose}><X size={22} /></button>
          </div>
        </div>

        <div className={`${styles.body} ${selectionMode ? styles.bodyWithActions : ''}`}>
          {loading && <div className={styles.loading}><Loader2 size={22} className={styles.spin} /> {t('messaging.loading', 'Chargement…')}</div>}

          {!loading && items.length === 0 && (
            <div className={styles.empty}>{t('messaging.noMedia', 'Aucun élément partagé pour le moment.')}</div>
          )}

          {!loading && tab === 'medias' && groups.map(([label, rows]) => (
            <section key={label}>
              <div className={styles.groupLabel}>
                <strong>{label}</strong>
                {longDay(label) !== label && <span>{longDay(label)}</span>}
              </div>
              <div className={styles.grid}>
                {rows.map((it, rowIdx) => (
                  // Clé composite : unique même si deux entrées partagent un id
                  // (anciennes données, albums) - plus jamais d’avertissement.
                  <button key={`${String(it.id)}-${rowIdx}`} className={styles.mediaCell}
                    title={`${it.name || ''} · ${dayLabel(it.createdAt)} ${timeLabel(it.createdAt)}`}
                    onClick={() => { if (!selectionMode) setLightbox({ list: mediaItems, index: Math.max(0, mediaItems.indexOf(it)) }) }}>
                    <img src={it.url} alt={it.name || ''} loading="lazy" onError={(e) => { e.currentTarget.style.opacity = '0' }} />
                    <span className={styles.mediaSender}>@{it.expediteur?.prenom || t('messaging.unknown', 'Inconnu')}</span>
                    {selectionMode && (
                      <span className={styles.cellCheck} onClick={(e) => { e.stopPropagation(); toggle(it.id) }}>
                        {selected.includes(it.id) && <Check size={14} />}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </section>
          ))}

          {!loading && tab === 'docs' && groups.map(([label, rows]) => (
            <section key={label}>
              <div className={styles.groupLabel}><strong>{label}</strong><span>{longDay(label)}</span></div>
              <div className={styles.tableHead}>
                <span>{t('messaging.document', 'Document')}</span>
                <span>{t('messaging.caption', 'Légende')}</span>
                <span>{t('messaging.sentBy', 'Envoyé par')}</span>
                <span />
              </div>
              {rows.map((it) => {
                const e = ext(it.name)
                return (
                  <div className={styles.tableRow} key={`${String(it.id)}-${e}`}>
                    <div className={styles.docName}>
                      <span className={styles.fileIcon} style={{ color: extColor(e), background: `${extColor(e)}18` }}>{e}</span>
                      <div>
                        <button type="button" className={styles.docOpenName} title={t('messaging.viewDocument', 'Ouvrir le document')} onClick={() => setDocViewer(it)}>{it.name}</button>
                        <small>{[it.pages ? `${it.pages} ${t('messaging.pages', 'pages')}` : null, e, sizeLabel(it.size)].filter(Boolean).join(' · ')}</small>
                      </div>
                    </div>
                    <div className={styles.muted}>{t('messaging.noCaption', 'Aucune légende')}</div>
                    {sender(it)}
                    <div className={styles.rowActions}>
                      <button title={t('messaging.viewDocument', 'Ouvrir le document')} onClick={() => setDocViewer(it)}><FileText size={18} /></button>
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
              <div className={styles.groupLabel}><strong>{label}</strong><span>{longDay(label)}</span></div>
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

        {selectionMode && (
          <div className={styles.actionBar}>
            <button title={t('messaging.delete', 'Supprimer')} disabled={!selected.length} onClick={() => void deleteSelected()}><Trash2 size={20} /></button>
            <span className={styles.selectionCount}>{selected.length} {t('messaging.selected', 'sélectionné')}{selected.length > 1 ? 's' : ''}</span>
            <div className={styles.actionSpacer} />
            {onToggleImportant && (
              <button title={t('messaging.important', 'Marquer comme important')} disabled={!selected.length} onClick={() => { onToggleImportant(selected); setSelected([]); setSelectionMode(false) }}><Star size={20} /></button>
            )}
            <a title={t('messaging.download', 'Télécharger')} className={selected.length ? '' : styles.disabled} href={selected.length ? (items.find((i) => i.id === selected[0])?.url ?? '#') : undefined} download><Download size={20} /></a>
          </div>
        )}
      </div>

      {docViewer && <DocPreview key={String(docViewer.url)} item={docViewer} onClose={() => setDocViewer(null)} />}

      {lightbox && lightbox.list[lightbox.index] && (() => {
        const it = lightbox.list[lightbox.index]
        return (
          <div className={styles.lightbox} onClick={() => setLightbox(null)}>
            {lightbox.index > 0 && (
              <button className={`${styles.lightboxNav} ${styles.lightboxPrev}`} aria-label={t('messaging.gallery.previous', 'Précédent')}
                onClick={(e) => { e.stopPropagation(); setLightbox({ ...lightbox, index: lightbox.index - 1 }) }}>
                <ChevronLeft size={26} />
              </button>
            )}
            <img src={it.url} alt={it.name || ''} onClick={(e) => e.stopPropagation()} onError={(e) => { e.currentTarget.style.opacity = '0' }} />
            <div className={styles.lightboxMeta}>
              <strong>{it.name}</strong>
              <span>{dayLabel(it.createdAt)} · {timeLabel(it.createdAt)} · {sizeLabel(it.size)}</span>
              <span className={styles.lightboxCounter}>{lightbox.index + 1} / {lightbox.list.length}</span>
            </div>
            {lightbox.index < lightbox.list.length - 1 && (
              <button className={`${styles.lightboxNav} ${styles.lightboxNext}`} aria-label={t('messaging.gallery.next', 'Suivant')}
                onClick={(e) => { e.stopPropagation(); setLightbox({ ...lightbox, index: lightbox.index + 1 }) }}>
                <ChevronRight size={26} />
              </button>
            )}
            {onOpenInConversation && it.conversationId != null && (
              <button
                className={styles.lightboxMsgBtn}
                title={t('messaging.gallery.openInConversation', 'Ouvrir dans la conversation')}
                aria-label={t('messaging.gallery.openInConversation', 'Ouvrir dans la conversation')}
                onClick={(e) => { e.stopPropagation(); onOpenInConversation({ messageId: it.messageId, index: it.albumIndex ?? 0, conversationId: it.conversationId }) }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H12l-4.5 3.8v-3.8H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z" />
                </svg>
              </button>
            )}
            <button className={styles.lightboxClose} onClick={() => setLightbox(null)}><X size={26} /></button>
          </div>
        )
      })()}
    </div>
  )
}

/**
 * Visionneuse universelle de documents du gestionnaire de médias :
 * PDF (iframe), images, vidéos, audio en natif ; DOCX, XLSX, CSV, TXT, MD,
 * RTF, PPTX, ODT, ZIP, RAR, 7z… via le moteur d'aperçu partagé
 * (documentPreview). Tout échec retombe sur une carte avec téléchargement.
 */
function DocPreview({ item, onClose }: { item: any; onClose: () => void }) {
  const { t } = useTranslation()
  const [url, setUrl] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [failed, setFailed] = useState(false)
  const [docState, setDocState] = useState<'loading' | 'rendered' | 'none'>('loading')
  const boxRef = useRef<HTMLDivElement>(null)
  const name = String(item?.name ?? 'document')
  const mime = String(item?.mimeType ?? '').toLowerCase()
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  const kind = mime === 'application/pdf' || ext === 'pdf' ? 'pdf'
    : mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'].includes(ext) ? 'image'
      : mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v'].includes(ext) ? 'video'
        : mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a'].includes(ext) ? 'audio' : 'doc'

  useEffect(() => {
    // Aucune remise à zéro synchrone ici : le composant est remonté
    // (key = url du document) et repart de ses états initiaux.
    let cancelled = false
    let created: string | null = null
    fetch(item.url, { credentials: 'same-origin' })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob() })
      .then((blob) => {
        if (cancelled) return
        created = URL.createObjectURL(blob)
        setUrl(created)
        setFile(new File([blob], name, { type: blob.type || item.mimeType || '' }))
      })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true; if (created) URL.revokeObjectURL(created) }
  }, [item.url, item.mimeType, name])

  useEffect(() => {
    if (kind !== 'doc' || !file || !boxRef.current) return undefined
    let cancelled = false
    void renderDocumentPreview(file, boxRef.current).then((ok) => {
      if (!cancelled) setDocState(ok ? 'rendered' : 'none')
    })
    return () => { cancelled = true }
  }, [file, kind])

  const fallback = (
    <div className={styles.previewState}>
      <FileText size={44} />
      <p>{name}</p>
      <a className={styles.previewDownload} href={item.url} download={name}>{t('messaging.download', 'Télécharger')}</a>
    </div>
  )

  return (
    <div className={styles.previewBackdrop} onClick={onClose}>
      <div className={styles.previewModal} role="dialog" aria-modal="true" aria-label={name} onClick={(e) => e.stopPropagation()}>
        <div className={styles.previewHead}>
          <strong className={styles.previewName}>{name}</strong>
          <a className={styles.previewAction} href={url ?? item.url} download={name} title={t('messaging.download', 'Télécharger')} aria-label={t('messaging.download', 'Télécharger')}><Download size={20} /></a>
          <button className={styles.previewAction} onClick={onClose} aria-label={t('messaging.close', 'Fermer')} title={t('messaging.close', 'Fermer')}><X size={22} /></button>
        </div>
        <div className={styles.previewBody}>
          {failed ? fallback
            : !url ? <div className={styles.previewState}><Loader2 size={24} className={styles.spin} /> {t('messaging.loading', 'Chargement…')}</div>
              : kind === 'pdf' ? <iframe title={name} src={url} className={styles.previewFrame} />
                : kind === 'image' ? <img src={url} alt={name} className={styles.previewImg} />
                  : kind === 'video' ? <video src={url} controls className={styles.previewMedia} />
                    : kind === 'audio' ? <audio src={url} controls className={styles.previewAudio} />
                      : (
                        <>
                          <div ref={boxRef} className={styles.previewDoc} style={{ display: docState === 'rendered' ? undefined : 'none' }} aria-label={name} />
                          {docState === 'loading' && <div className={styles.previewState}><Loader2 size={24} className={styles.spin} /> {t('messaging.loading', 'Chargement…')}</div>}
                          {docState === 'none' && fallback}
                        </>
                      )}
        </div>
      </div>
    </div>
  )
}
