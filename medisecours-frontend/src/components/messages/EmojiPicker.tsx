'use client'

/** Sélecteur d'émojis complet : catégories, recherche et récents. */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Car, Clock, Lightbulb, Search, Smile, Sparkles, Trophy, Flag, Utensils, Users } from 'lucide-react'

const CATEGORIES: Record<string, string[]> = {
  recent: ['😅','😃','🙌','🥰','😢','🥺','🤗','🥰','😍','🙏','❤️'],
  smileys: ['😀','😃','😄','😁','😆','😅','😂','🤣','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','😝','😜','🤪','🤨','🧐','🤓','😎','🥳','😏','😒','😞','😔','😟','😕','🙁','😣','😖','😫','😩','🥺','😢','😭','😤','😠','😡','🤬','🤯','😳','🥵','🥶','😱','😨','😰','😥','😓','🤗','🤔','🤭','🤫','🤥','😶','😐','😑','😬','🙄','😯','😦','😧','😮','😲','🥱','😴','🤤','😪','😵','🤐','🥴','🤢','🤮','🤧','😷','🤒','🤕'],
  people: ['👶','👧','🧒','👦','👩','🧑','👨','👩‍🦱','🧑‍🦱','👨‍🦱','👩‍🦰','🧑‍🦰','👨‍🦰','👱‍♀️','👱','👱‍♂️','🧓','👴','👵','🙴','🤵','👰','🤰','🤱','👼','🎅','🤶','🦸','🦹','🧙','🧚','🧛','🧜','🧝','💂','🕵️','👷','🤖','👹','👺','💀','👻','👽','👾'],
  nature: ['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯','🦁','🐮','🐷','🐸','🐵','🐔','🐧','🐦','🐤','🦆','🦅','🦉','🦇','🐺','🐗','🐴','🦄','🐝','🐛','🦋','🐌','🐞','🐜','🕷️','🦂','🐢','🐍','🦎','🦖','🦕','🐙','🦑','🦐','🦀','🐠','🐟','🐬','🐳','🦈','🌱','🌿','🍀','🍁','🍂','🌸','🌺','🌻','🌹','🌷'],
  food: ['🍏','🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🫐','🍈','🍒','🍑','🥭','🍍','🥥','🥝','🍅','🍆','🥑','🥦','🥬','🥒','🌶️','🌽','🥕','🧄','🧅','🥔','🍠','🥐','🥯','🍞','🥖','🧀','🥚','🍳','🥞','🧇','🥓','🍔','🍟','🍕','🌭','🥪','🌮','🌯','🥗','🍜','🍝','🍣','🍱','🍤','🍙','🎂','🍰','🧁','🍫','🍬','🍭','☕','🍵','🧃','🍺','🍻','🥂','🍷'],
  activity: ['⚽','🏀','🏈','⚾','🥎','🎾','🏐','🏉','🎱','🏓','🏸','🥅','🏒','🏑','🏏','🥍','🏹','🎣','🥊','🥋','🎽','🛹','🛼','🛷','⛸️','🥌','🎿','⛷️','🏂','🏋️','🤼','🤸','⛹️','🤺','🤾','🏌️','🏇','🧘','🏄','🏊','🤽','🚣','🧗','🚴','🚵','🎯','🎮','🎲','🎭','🎨','🎤','🎧','🎼','🎹','🥁','🎷','🎺','🎸','🎻'],
  travel: ['🚗','🚕','🚙','🚌','🚎','🏎️','🚓','🚑','🚒','🚐','🛻','🚚','🚛','🚜','🏍️','🛵','🚲','🛴','🛹','🚁','✈️','🛫','🛬','🪂','💺','🚀','🛸','🚢','⛵','🛶','🚤','🛥️','⚓','🗺️','🗿','🗽','🗼','🏰','🏯','🏟️','🎡','🎢','🎠','⛲','⛺','🌋','🗻','🏔️','🏕️','🏖️','🏜️','🏝️','🏞️','🏙️','🌃','🌉','🌌'],
  objects: ['⌚','📱','📲','💻','⌨️','🖥️','🖨️','🖱️','🖲️','💽','💾','💿','📀','📷','📸','📹','🎥','📞','☎️','📟','📠','📺','📻','🎙️','🎚️','🎛️','🧭','⏱️','⏲️','⏰','🕰️','⌛','⏳','📡','🔋','🔌','💡','🔦','🕯️','🧯','🛢️','💸','💵','💴','💶','💷','💰','💳','🧾','💎','⚖️','🔧','🔨','⚒️','🛠️','⛏️','🔩','⚙️','🧰','🧲','🔫','💣','🔪','🗡️','⚔️','🛡️','🚬','⚰️','⚱️','🏺'],
  symbols: ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝','💟','☮️','✝️','☪️','🕉️','☸️','✡️','🔯','🕎','☯️','☦️','🛐','⛎','♈','♉','♊','♋','♌','♍','♎','♏','♐','♑','♒','♓','🆔','⚡','🔥','💥','❄️','☃️','⛄','☄️','💫','⭐','🌟','✨','⚠️','🚫','⛔','📛','🔰','✅','☑️','✔️','❌','❎','➕','➖','➗','✖️','💯','💢','💬','💭','🗯️'],
  flags: ['🇨🇲','🇫🇷','🇺🇸','🇬🇧','🇩🇪','🇪🇸','🇮🇹','🇨🇳','🇯🇵','🇰🇷','🇮🇳','🇧🇷','🇨🇦','🇦🇺','🇿🇦','🇳🇬','🇸🇳','🇨🇮','🇲🇦','🇩🇿','🇹🇳','🇪🇬','🇰🇪','🇬🇭','🇺🇬','🇹🇿','🇷🇼','🇧🇪','🇨🇭','🇸🇪','🇳🇴','🇳🇱','🇵🇹','🇬🇷','🇹🇷','🇷🇺','🇺🇦','🇵🇱','🇦🇪','🇸🇦','🇶🇦','🇮🇱','🇮🇷','🇮🇶','🇵🇰','🇧🇩','🇳🇵','🇱🇰','🇹🇭','🇻🇳','🇵🇭','🇲🇾','🇮🇩','🇸🇬'],
}

type Props = { onPick: (value: string) => void; onClose: () => void; mode?: 'emoji' | 'reaction' | 'sticker' }
const stickerPack = ['👍','❤️','😂','🎉','🙏','💪','🔥','✨','🤝','😍','🚑','🩺','💊','☕','🌿','⭐','🎂','🤗','🥳','😎','🤔','😴','🙌','👏']

export default function EmojiPicker({ onPick, onClose, mode = 'emoji' }: Props) {
  const { t } = useTranslation()
  const [category, setCategory] = useState('recent')
  const [query, setQuery] = useState('')
  const isSticker = mode === 'sticker'

  const list = useMemo(() => {
    if (isSticker) return stickerPack
    if (query.trim()) {
      const needle = query.trim().toLowerCase()
      return Object.values(CATEGORIES).flat().filter((e, i, arr) => arr.indexOf(e) === i && e.toLowerCase().includes(needle))
    }
    return CATEGORIES[category] ?? CATEGORIES.recent
  }, [category, query, isSticker])

  const tabs = [
    { id: 'recent', icon: <Clock size={17} /> },
    { id: 'smileys', icon: <Smile size={17} /> },
    { id: 'people', icon: <Users size={17} /> },
    { id: 'nature', icon: <Sparkles size={17} /> },
    { id: 'food', icon: <Utensils size={17} /> },
    { id: 'activity', icon: <Trophy size={17} /> },
    { id: 'travel', icon: <Car size={17} /> },
    { id: 'objects', icon: <Lightbulb size={17} /> },
    { id: 'symbols', icon: <Smile size={17} /> },
    { id: 'flags', icon: <Flag size={17} /> },
  ]

  return (
    <div style={{ position: 'absolute', bottom: 46, right: 0, zIndex: 45, width: 460, maxWidth: 'calc(100vw - 24px)', background: '#fff', borderRadius: 12, boxShadow: '0 8px 30px rgba(0,0,0,.2)', padding: 10 }}>
      {!isSticker && (
        <>
          <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid #e9edef', paddingBottom: 6, overflowX: 'auto' }}>
            {tabs.map((tab) => (
              <button key={tab.id} onClick={() => { setCategory(tab.id); setQuery('') }}
                style={{ border: 'none', background: 'transparent', borderBottom: category === tab.id && !query ? '3px solid #00a884' : '3px solid transparent', padding: '6px 8px', cursor: 'pointer', color: category === tab.id ? '#00a884' : '#8696a0' }}>
                {tab.icon}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, border: '2px solid #00a884', borderRadius: 22, padding: '7px 12px', margin: '10px 0' }}>
            <Search size={17} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('messaging.searchEmoji', 'Rechercher un emoji')}
              style={{ flex: 1, border: 'none', outline: 'none', fontSize: 13 }} />
          </div>
        </>
      )}
      <div style={{ fontSize: 12, fontWeight: 600, color: '#667781', margin: '6px 4px 8px' }}>
        {isSticker ? t('messaging.stickers', 'Stickers') : query ? t('messaging.results', 'Résultats') : t('messaging.recent', 'Récent')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9,1fr)', gap: 2, maxHeight: 200, overflowY: 'auto' }}>
        {list.map((e, i) => (
          <button key={`${e}-${i}`} onClick={() => { onPick(e); onClose() }} style={{ border: 'none', background: 'transparent', fontSize: 23, padding: 4, cursor: 'pointer', borderRadius: 6 }}>{e}</button>
        ))}
      </div>
    </div>
  )
}
