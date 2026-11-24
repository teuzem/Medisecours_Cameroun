'use client'

/** Sélecteur d'émojis et de stickers, catalogue local sans dépendance externe. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

const EMOJIS = ['😀','😂','🥰','😍','😎','🤔','😢','😡','👍','👎','👏','🙏','💪','🤝','❤️','💚','🔥','✨','🎉','🎂','☕','🌿','🏥','💊','🩺','📎','📍','📞','✅','⚠️','🚑','👶','🧬','🌍','🍀','⭐','💡','🎁','🤗','😴']
const STICKERS = ['👍','❤️','😂','🎉','🙏','💪','🔥','✨','🤝','😍','🚑','🩺','💊','☕','🌿','⭐','🎂','🤗']

export default function EmojiPicker({ onPick, onClose, mode = 'emoji' }: { onPick: (value: string) => void; onClose: () => void; mode?: 'emoji' | 'reaction' | 'sticker' }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'emoji' | 'sticker'>(mode === 'sticker' ? 'sticker' : 'emoji')
  const list = tab === 'sticker' ? STICKERS : EMOJIS

  return (
    <div style={{ position: 'absolute', bottom: 46, right: 0, zIndex: 45, width: 300, background: '#fff', borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,.18)', padding: 8 }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
        <button onClick={() => setTab('emoji')} style={{ flex: 1, border: 'none', borderRadius: 6, padding: 5, background: tab === 'emoji' ? '#d9fdd3' : 'transparent', cursor: 'pointer', fontSize: 12 }}>{t('messaging.emojis', 'Émojis')}</button>
        <button onClick={() => setTab('sticker')} style={{ flex: 1, border: 'none', borderRadius: 6, padding: 5, background: tab === 'sticker' ? '#d9fdd3' : 'transparent', cursor: 'pointer', fontSize: 12 }}>{t('messaging.stickers', 'Stickers')}</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 2, maxHeight: 220, overflowY: 'auto' }}>
        {list.map((e, i) => (
          <button key={`${e}-${i}`} onClick={() => { onPick(e); onClose() }} style={{ border: 'none', background: 'transparent', fontSize: 22, padding: 4, cursor: 'pointer', borderRadius: 6 }}>{e}</button>
        ))}
      </div>
    </div>
  )
}
