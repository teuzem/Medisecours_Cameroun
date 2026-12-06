'use client'

/** Menu « trois points » de l'en-tête du chat, avec toutes les actions disponibles. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArchiveRestore, BellOff, CalendarPlus, ChevronRight, Download, Info, Link2, Paintbrush,
  Search, Star, Trash2, UserCheck, Users, X,
} from 'lucide-react'

type Props = {
  isGroup?: boolean
  muted: boolean
  favorite: boolean
  archived?: boolean
  onToggleArchive?: () => void
  onToggleMute: () => void
  onToggleFavorite: () => void
  onSelectMessages: () => void
  onSearch: () => void
  onInfo: () => void
  onTheme: () => void
  onExport: () => void
  onCloseChat: () => void
  onCallLink: () => void
  onNewGroupCall: () => void
  onReport: () => void
  onBlock?: () => void
  onAddToList: () => void
  onEvent: () => void
  onEphemeral?: () => void
}

export default function ChatHeaderMenu(p: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [submenu, setSubmenu] = useState<string | null>(null)

  const run = (fn: () => void) => { fn(); setOpen(false); setSubmenu(null) }

  return (
    <div style={{ position: 'relative' }}>
      <button onClick={() => setOpen((v) => !v)} title={t('messaging.more', 'Plus')}
        style={{ border: 'none', background: 'transparent', color: '#54656f', cursor: 'pointer', padding: 4, display: 'flex' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
      </button>

      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 48 }} onClick={() => { setOpen(false); setSubmenu(null) }} />
          <div style={{ position: 'absolute', top: 32, right: 0, zIndex: 49, width: 320, maxHeight: '80vh', overflowY: 'auto', background: '#fff', borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,.2)', padding: 6 }}>
            <Item icon={<Info size={18} />} label={t('messaging.contactInfo', 'Infos du contact')} onClick={() => run(p.onInfo)} />
            <Item icon={<Search size={18} />} label={t('messaging.searchInChat', 'Rechercher')} onClick={() => run(p.onSearch)} />
            <Item icon={<UserCheck size={18} />} label={t('messaging.selectMessages', 'Sélectionner des messages')} onClick={() => run(p.onSelectMessages)} />
            <Item icon={<BellOff size={18} />} label={t('messaging.silentMode', 'Mode silencieux')} value={p.muted ? t('messaging.yes', 'Oui') : t('messaging.no', 'Non')} onClick={() => { p.onToggleMute(); setSubmenu(null) }} hasChevron />
            <Item icon={<ClockIcon />} label={t('messaging.ephemeralMessages', 'Messages éphémères')} onClick={() => run(p.onEphemeral ?? p.onInfo)} />
            <Item icon={<Paintbrush size={18} />} label={t('messaging.chatTheme', 'Thème de la discussion')} onClick={() => run(p.onTheme)} />
            <Item icon={<Star size={18} />} label={p.favorite ? t('messaging.removeFavorite', 'Retirer des favoris') : t('messaging.addFavorite', 'Ajouter aux favoris')} onClick={() => { p.onToggleFavorite(); setSubmenu(null) }} />
            {p.archived && p.onToggleArchive && <Item icon={<ArchiveRestore size={18} />} label={t('messaging.unarchive', 'Désarchiver')} onClick={() => run(p.onToggleArchive!)} />}
            <Item icon={<Link2 size={18} />} label={t('messaging.addToList', 'Ajouter à la liste')} onClick={() => run(p.onAddToList)} />
            <Item icon={<Download size={18} />} label={t('messaging.exportChat', 'Exporter la discussion')} onClick={() => run(p.onExport)} />
            <Item icon={<X size={18} />} label={t('messaging.closeChat', 'Fermer la discussion')} onClick={() => run(p.onCloseChat)} />
            <Sep />
            <Item icon={<Link2 size={18} />} label={t('messaging.callLink', 'Envoyer le lien d’appel')} onClick={() => run(p.onCallLink)} />
            <Item icon={<Users size={18} />} label={t('messaging.newGroupCall', 'Nouvel appel de groupe')} onClick={() => run(p.onNewGroupCall)} />
            <Sep />
            <Item icon={<CalendarPlus size={18} />} label={t('messaging.newEvent', 'Nouvel événement')} onClick={() => run(p.onEvent)} />
            <Item icon={<Trash2 size={18} />} label={t('messaging.report', 'Signaler')} onClick={() => run(p.onReport)} />
            {p.onBlock && <Item icon={<X size={18} />} label={t('messaging.block', 'Bloquer')} onClick={() => run(p.onBlock!)} />}
          </div>
        </>
      )}
    </div>
  )
}

function ClockIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
}

function Sep() { return <div style={{ height: 1, background: '#e9edef', margin: '5px 4px' }} /> }

function Item({ icon, label, value, onClick, hasChevron }: { icon: React.ReactNode; label: string; value?: string; onClick: () => void; hasChevron?: boolean }) {
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '9px 10px', border: 'none', background: 'transparent', borderRadius: 6, cursor: 'pointer', textAlign: 'left', color: '#111b21' }}
      onMouseEnter={(e) => { e.currentTarget.style.background = '#f5f6f6' }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}>
      <span style={{ color: '#54656f', display: 'flex' }}>{icon}</span>
      <span style={{ flex: 1, fontSize: 13.5 }}>{label}</span>
      {value && <span style={{ fontSize: 12, color: '#8696a0' }}>{value}</span>}
      {hasChevron && <ChevronRight size={16} color="#8696a0" />}
    </button>
  )
}
