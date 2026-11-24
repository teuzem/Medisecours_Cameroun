'use client'

/**
 * Sélecteur WhatsApp alimenté par emoji-picker-react (recette officielle
 * « WhatsApp keyboard »). Le jeu d'emoji est chargé automatiquement par la
 * bibliothèque, y compris la recherche, les catégories, les tons de peau et
 * les récents. Les GIF et stickers utilisent la fonctionnalité « custom
 * emojis » de la même bibliothèque : aucun tableau d'emoji codé en dur.
 */

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as Picker from 'emoji-picker-react/primitives'
import type { EmojiClickData } from 'emoji-picker-react'
import frData from 'emoji-picker-react/data/emojis-fr'
import { Smile } from 'lucide-react'
import styles from './EmojiPicker.module.css'

export type PickKind = 'emoji' | 'gif' | 'sticker'

/** GIF publics Giphy : diffusés par leur CDN, sans clé d'API requise. */
const GIF_ITEMS = [
  { gifId: '3o7abKhOpu0NwenH3O', label: 'Oui' },
  { gifId: '26FLdmIp6wJr91JAI', label: 'Super' },
  { gifId: 'gPhN8h25PBpTM', label: 'Bravo' },
  { gifId: 'd5HtyLodzPhdG', label: 'Merci' },
  { gifId: '3o6Zs9Isk6bcU', label: 'Joie' },
  { gifId: '3o7TKMt1VVNkHV2PaE', label: 'Félicitations' },
  { gifId: '3o85xIO33l7RlmLR4I', label: 'Danser' },
  { gifId: '3o7qE1YN7aBOFPRw8E', label: 'Applaudissements' },
]

/** Stickers : images Twemoji servies par jsDelivr, gérées comme des emoji personnalisés. */
const STICKER_CODES = [
  '1f600', '1f602', '1f60d', '1f44d', '2764-fe0f', '1f389', '1f525', '1f62d',
  '1f60e', '1f44f', '1f64c', '1f31f', '1f4a1', '1f47d', '1f4a9', '1f91d',
  '1f469-200d-2695-fe0f', '1f48a', '1f4c5', '1f3a0',
]

type Props = {
  onPick: (value: string, kind?: PickKind) => void
  onClose: () => void
  mode?: 'emoji' | 'reaction' | 'sticker'
  /** « floating » au-dessus du composeur, « inline » dans un formulaire. */
  placement?: 'floating' | 'inline'
}

export default function EmojiPicker({ onPick, onClose, mode = 'emoji', placement = 'floating' }: Props) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<PickKind>(mode === 'sticker' ? 'sticker' : 'emoji')

  const gifs = useMemo(() => GIF_ITEMS.map((g) => ({
    id: `gif-${g.gifId}`,
    names: [g.label, 'gif', g.gifId],
    imgUrl: `https://media.giphy.com/media/${g.gifId}/giphy.gif`,
    group: 'gifs',
  })), [])

  const stickers = useMemo(() => STICKER_CODES.map((code) => ({
    id: `sticker-${code}`,
    names: ['sticker', code],
    imgUrl: `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/${code}.png`,
    group: 'stickers',
  })), [])

  const isEmoji = tab === 'emoji'
  const customEmojis = tab === 'gif' ? gifs : tab === 'sticker' ? stickers : []
  const categories = isEmoji ? undefined : [{
    category: Picker.Categories.CUSTOM,
    group: tab,
    name: tab === 'gif' ? t('messaging.gif', 'GIF') : t('messaging.stickers', 'Stickers'),
  }]

  const handleClick = (data: EmojiClickData) => {
    if (data.isCustom) {
      const item = customEmojis.find((c) => c.id === data.unified)
      onPick(item?.imgUrl ?? data.imageUrl, tab)
    } else {
      onPick(data.emoji, 'emoji')
    }
    onClose()
  }

  return (
    <div className={`${styles.wrapper} ${placement === 'inline' ? styles.wrapperInline : styles.wrapperFloating}`}>
      <Picker.Root
        appearance="default"
        colorScheme="light"
        className={styles.waPicker}
        emojiData={isEmoji ? frData : undefined}
        customEmojis={customEmojis}
        categories={categories}
        onEmojiClick={handleClick}
        labels={{
          searchPlaceholder: isEmoji
            ? t('messaging.searchEmoji', 'Rechercher un emoji')
            : t('messaging.searchMedia', 'Rechercher un GIF ou un sticker'),
          searchLabel: t('messaging.searchEmoji', 'Rechercher un emoji'),
          searchClear: t('messaging.clear', 'Effacer'),
          searchResultsNone: t('messaging.noResult', 'Aucun résultat'),
          categoryNavigation: t('messaging.categories', 'Catégories'),
        }}
      >
        {isEmoji && <Picker.CategoryNav />}
        <Picker.Search />
        <Picker.Viewport>
          <Picker.List />
          <Picker.Empty />
          <Picker.Loading />
          <Picker.LoadError />
        </Picker.Viewport>
      </Picker.Root>

      <div className={styles.tabs} role="tablist" aria-label={t('messaging.mediaTabs', 'Type de contenu')}>
        <button type="button" role="tab" aria-selected={isEmoji}
          className={isEmoji ? styles.tabActive : ''} onClick={() => setTab('emoji')}>
          <Smile size={17} /> {t('messaging.emojiTab', 'Emojis')}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'gif'}
          className={tab === 'gif' ? styles.tabActive : ''} onClick={() => setTab('gif')}>
          GIF
        </button>
        <button type="button" role="tab" aria-selected={tab === 'sticker'}
          className={tab === 'sticker' ? styles.tabActive : ''} onClick={() => setTab('sticker')}>
          {t('messaging.stickers', 'Stickers')}
        </button>
      </div>
    </div>
  )
}
