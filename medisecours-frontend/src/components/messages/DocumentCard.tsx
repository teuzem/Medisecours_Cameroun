'use client'

/** Carte de document WhatsApp : type, pages, poids, aperçu et détails. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Download, FileArchive, FileSpreadsheet, FileText, Image as ImageIcon, Presentation } from 'lucide-react'
import type { ChatMessage } from '@/hooks/useMessaging'

function fileMeta(name?: string, mime?: string) {
  const ext = (name?.split('.').pop() || mime?.split('/').pop() || 'DOC').toUpperCase().slice(0, 5)
  if (['PDF'].includes(ext) || mime === 'application/pdf') return { ext: 'PDF', color: '#d64545', Icon: FileText }
  if (['XLS', 'XLSX', 'CSV', 'ODS'].includes(ext)) return { ext, color: '#1e8e5a', Icon: FileSpreadsheet }
  if (['DOC', 'DOCX', 'ODT', 'RTF', 'TXT', 'MD'].includes(ext)) return { ext, color: '#2f6fd0', Icon: FileText }
  if (['PPT', 'PPTX', 'ODP'].includes(ext)) return { ext, color: '#d97706', Icon: Presentation }
  if (['ZIP', 'RAR', '7Z', 'TAR', 'GZ'].includes(ext)) return { ext, color: '#64748b', Icon: FileArchive }
  if (mime?.startsWith('image/')) return { ext, color: '#7c5ce7', Icon: ImageIcon }
  return { ext, color: '#54656f', Icon: FileText }
}

function sizeLabel(size?: number) {
  if (!size) return ''
  if (size >= 1024 * 1024) return `${(size / 1048576).toFixed(1)} Mo`
  if (size < 1024) return `${size} o`
  return `${Math.round(size / 1024)} Ko`
}

export default function DocumentCard({ message, onOpen }: { message: ChatMessage; onOpen?: () => void }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const url = message.media?.contentUrl ?? message.media?.['@id'] ?? ''
  const name = message.media?.originalName ?? message.contenu ?? t('messaging.document', 'Document')
  const mime = message.media?.mimeType ?? undefined
  const size = message.media?.size ?? Number(message.payload?.size ?? 0)
  const pages = message.payload?.pages as number | null | undefined
  const preview = message.payload?.previewUrl as string | undefined
  const { ext, color, Icon } = fileMeta(name, mime)
  const parts = [pages ? `${pages} ${t('messaging.pages', 'pages')}` : null, ext, sizeLabel(size)].filter(Boolean)

  return (
    <div style={{ minWidth: 220, width: '100%' }}>
      {preview && <img src={preview} alt="" style={{ width: '100%', maxHeight: 150, objectFit: 'cover', borderRadius: 6, marginBottom: 6 }} />}
      <button type="button" onClick={onOpen} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', border: 'none', background: 'transparent', padding: 0, cursor: onOpen ? 'pointer' : 'default', textAlign: 'left', color: '#111b21' }}>
        <span style={{ width: 46, height: 46, borderRadius: 6, background: `${color}18`, color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, position: 'relative' }}>
          <Icon size={30} />
          <small style={{ position: 'absolute', bottom: 2, fontSize: 8, fontWeight: 800 }}>{ext.slice(0, 4)}</small>
        </span>
        <span style={{ minWidth: 0, flex: 1 }}>
          <strong style={{ display: 'block', fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</strong>
          <small style={{ display: 'block', color: '#667781', fontSize: 11.5, marginTop: 3 }}>{parts.join(' · ')}</small>
        </span>
      </button>
      <button onClick={() => setOpen((v) => !v)} title={t('messaging.details', 'Détails')}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', border: 'none', background: 'transparent', color: '#8696a0', cursor: 'pointer', padding: '4px 0' }}>
        <ChevronDown size={16} style={{ transform: open ? 'rotate(180deg)' : undefined }} />
      </button>
      {open && (
        <div style={{ fontSize: 11.5, color: '#54656f', background: 'rgba(255,255,255,.55)', borderRadius: 6, padding: '8px 10px', marginTop: 4, lineHeight: 1.6 }}>
          <div>{t('messaging.fileName', 'Nom')} : {name}</div>
          <div>{t('messaging.fileType', 'Type')} : {mime || ext}</div>
          <div>{t('messaging.fileSize', 'Taille')} : {sizeLabel(size) || '—'}</div>
          <a href={url} download style={{ color: '#00a884', display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 4, textDecoration: 'none' }}><Download size={13} /> {t('messaging.download', 'Télécharger')}</a>
        </div>
      )}
    </div>
  )
}
