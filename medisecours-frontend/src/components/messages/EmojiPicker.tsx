'use client'

/**
 * Sélecteur WhatsApp : emojis via emoji-picker-react (recherche,
 * catégories, tons de peau, récents), GIF et stickers dans des panneaux
 * dédiés avec recherche locale. Les stickers sont les images Twemoji
 * hébergées dans public/stickers (dessinables sur le canevas d’édition
 * sans CORS) ; les GIF viennent du CDN public de Giphy.
 */

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as Picker from 'emoji-picker-react/primitives'
import type { EmojiClickData } from 'emoji-picker-react'
import frData from 'emoji-picker-react/data/emojis-fr'
import { Clock, Search, Smile, Star } from 'lucide-react'
import styles from './EmojiPicker.module.css'

export type PickKind = 'emoji' | 'gif' | 'sticker'

/**
 * Banque GIF vérifiée un par un (chaque URL répond en image/gif) :
 * réactions Giphy encore actives + animations libres Wikimedia Commons.
 * Les anciens identifiants morts (404) ont été retirés.
 */
const GIF_ITEMS: Array<{ url: string; label: string }> = [
  { url: 'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy.gif', label: 'Oui parfait' },
  { url: 'https://media.giphy.com/media/26FLdmIp6wJr91JAI/giphy.gif', label: 'Super génial' },
  { url: 'https://media.giphy.com/media/3o7TKMt1VVNkHV2PaE/giphy.gif', label: 'Félicitations bravo fête' },
  { url: 'https://media.giphy.com/media/3o85xIO33l7RlmLR4I/giphy.gif', label: 'Danser joie fête' },
  { url: 'https://media.giphy.com/media/3o7qE1YN7aBOFPRw8E/giphy.gif', label: 'Applaudissements bravo' },
  { url: 'https://media.giphy.com/media/1d7F9xyq6j7C1ojbC5/giphy.gif', label: 'Merci' },
  { url: 'https://media.giphy.com/media/aVgaFxzKX9E64/giphy.gif', label: 'Merci' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/81/Cat_funny_gif.gif/330px-Cat_funny_gif.gif', label: 'Chat drôle marrant cat' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1e/Wedding_dance_animation_during_a_performance_at_Skansen.gif/330px-Wedding_dance_animation_during_a_performance_at_Skansen.gif', label: 'Danser mariage fête dance party' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/03/Skipping_rope_dance_2021-02-09.gif/330px-Skipping_rope_dance_2021-02-09.gif', label: 'Danser corde sauter' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/Scratch_BG_hearth-shape-drawing-1.gif/330px-Scratch_BG_hearth-shape-drawing-1.gif', label: 'Cœur dessin amour' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bb/Greek-russian-heart-animated.gif/330px-Greek-russian-heart-animated.gif', label: 'Cœur animé amour love heart' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/3D-british-heart-animated.gif/330px-3D-british-heart-animated.gif', label: 'Cœur 3D amour' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3c/Austrian-heart-jumping.gif/330px-Austrian-heart-jumping.gif', label: 'Cœur qui saute amour' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/British-heart-jumping.gif/330px-British-heart-jumping.gif', label: 'Cœur qui saute amour' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cd/Animated_Fireworks.gif/330px-Animated_Fireworks.gif', label: 'Feux d’artifice fête célébration fireworks' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/63/Fogos_artificiais_-_Fuegos_artificiales_-_Fireworks_-_Santa_Minia_2014_-_Brion_-_Animacion_-_02.gif/330px-Fogos_artificiais_-_Fuegos_artificiales_-_Fireworks_-_Santa_Minia_2014_-_Brion_-_Animacion_-_02.gif', label: 'Feux d’artifice fête célébration fireworks' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/81/Fogos_artificiais_-_Fuegos_artificiales_-_Fireworks_-_Santa_Minia_2014_-_Brion_-_Animacion_-_01.gif/330px-Fogos_artificiais_-_Fuegos_artificiales_-_Fireworks_-_Santa_Minia_2014_-_Brion_-_Animacion_-_01.gif', label: 'Feux d’artifice fête célébration fireworks' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/Fogos_artificiais_-_Fuegos_artificiales_-_Fireworks_-_Santa_Minia_2014_-_Brion_-_Animacion_-_04.gif/330px-Fogos_artificiais_-_Fuegos_artificiales_-_Fireworks_-_Santa_Minia_2014_-_Brion_-_Animacion_-_04.gif', label: 'Feux d’artifice fête célébration fireworks' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fb/Fogos_artificiais_-_Fuegos_artificiales_-_Fireworks_-_Santa_Minia_2014_-_Brion_-_Animacion_-_06.gif/330px-Fogos_artificiais_-_Fuegos_artificiales_-_Fireworks_-_Santa_Minia_2014_-_Brion_-_Animacion_-_06.gif', label: 'Feux d’artifice fête célébration fireworks' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/29/Dog_wiggling_tail.gif/330px-Dog_wiggling_tail.gif', label: 'Chien content qui remue la queue dog happy' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/92/Happy_New_Year%21.gif/330px-Happy_New_Year%21.gif', label: 'Bonne année fête célébration' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/07/Thumbsup.gif/330px-Thumbsup.gif', label: 'Pouce levé super bravo thumbs up' },
  { url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fd/Wikipedia20_animated_Confetti.gif/330px-Wikipedia20_animated_Confetti.gif', label: 'Confettis fête célébration confetti party' },
  { url: 'https://upload.wikimedia.org/wikipedia/commons/5/51/Conf1921.gif', label: 'Confettis fête célébration confetti party' },
]

/** Stickers Twemoji (jsDelivr) : code Unicode → mots-clés FR pour la recherche. */
const STICKERS: Array<{ code: string; names: string }> = [
  { code: '1f600', names: 'sourire joyeux content' },
  { code: '1f602', names: 'rire larmes hilarant' },
  { code: '1f60d', names: 'amour yeux cœurs' },
  { code: '1f60e', names: 'cool lunettes soleil' },
  { code: '1f44d', names: 'pouce haut ok super' },
  { code: '1f44f', names: 'applaudir bravo mains' },
  { code: '1f64c', names: 'levant mains victoire' },
  { code: '2764', names: 'cœur rouge amour' },
  { code: '1f525', names: 'feu chaud fort' },
  { code: '1f389', names: 'fête confettis anniversaire' },
  { code: '1f31f', names: 'étoile brillante super' },
  { code: '1f4a1', names: 'idée ampoule lumière' },
  { code: '1f62d', names: 'pleurer rire triste' },
  { code: '1f621', names: 'énervé colère rouge' },
  { code: '1f622', names: 'triste pleurer larme' },
  { code: '1f60f', names: 'malicieux sourire coquin' },
  { code: '1f609', names: 'clin œil charme' },
  { code: '1f60a', names: 'heureux rougissant douceur' },
  { code: '1f4a9', names: 'caca humour' },
  { code: '1f47d', names: 'extraterrestre alien' },
  { code: '1f917', names: 'câlin câliner tendre' },
  { code: '1f91d', names: 'poignée main accord partenaires' },
  { code: '1f919', names: 'rock métal cornes' },
  { code: '270c', names: 'victoire paix doigts' },
  { code: '1f918', names: 'je t’aime geste' },
  { code: '1f495', names: 'cœur cupidon amour' },
  { code: '1f498', names: 'cœur étincelant amour' },
  { code: '1f49a', names: 'cœur vert amour' },
  { code: '1f499', names: 'cœur bleu amour' },
  { code: '1f49c', names: 'cœur violet amour' },
  { code: '1f9e1', names: 'cœur orange amour' },
  { code: '1f48a', names: 'baiser lèvres amour' },
  { code: '1f4af', names: 'colère explosion' },
  { code: '1f4a5', names: 'collision boum explosion' },
  { code: '1f38a', names: 'confettis fête célébration' },
  { code: '1f3c6', names: 'trophée champion victoire' },
  { code: '1f3a0', names: 'cirque clown fête' },
  { code: '1f92a', names: 'fou fou rire' },
  { code: '1f60e', names: 'cool détendu' },
  { code: '1f637', names: 'masque malade docteur' },
  { code: '1f634', names: 'dormir nuit zzz fatigue' },
  { code: '1f62d', names: 'fort pleurer rire' },
  { code: '1f60d', names: 'amoureux cœurs yeux' },
  { code: '1f618', names: 'baiser amoureux' },
  { code: '1f64f', names: 'mains prière merci svp' },
  { code: '1f4c5', names: 'calendrier date événement' },
  { code: '1f469-200d-2695-fe0f', names: 'femme médecin docteure santé' },
  { code: '1f468-200d-2695-fe0f', names: 'homme médecin docteur santé' },
  { code: '1f48a', names: 'bisou amour lèvres' },
  { code: '1f525', names: 'feu hot tendance' },
  { code: '1f31e', names: 'soleil été jour' },
  { code: '1f319', names: 'lune nuit' },
  { code: '1f600', names: 'content sourire' },
  { code: '263a', names: 'sourire soleil doux' },
]

// Stickers hébergés localement (public/stickers) : chargement garanti
// dans tous les environnements et dessin sur le canevas sans CORS.
const stickerUrl = (code: string) => `/stickers/${code}.png`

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
  const [query, setQuery] = useState('')

  // Le mode demandé peut changer sans démontage (Emoji → Stickers) :
  // l’onglet affiché suit alors la demande (ajustement pendant le rendu).
  const [prevMode, setPrevMode] = useState(mode)
  if (mode !== prevMode) {
    setPrevMode(mode)
    if (mode === 'sticker') setTab('sticker')
  }
  // Bibliothèque complète (public/stickers/index.json, ~1800 stickers),
  // chargée à la première ouverture de l’onglet ; repli sur la sélection
  // intégrée tant que le chargement n’est pas terminé ou s’il échoue.
  const [allStickers, setAllStickers] = useState<Array<{ code: string; names: string }> | null>(null)

  useEffect(() => {
    if (tab !== 'sticker' || allStickers) return
    let cancelled = false
    fetch('/stickers/index.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('index'))))
      .then((data: Array<{ code: string; names: string }>) => { if (!cancelled && Array.isArray(data) && data.length > 0) setAllStickers(data) })
      .catch(() => { /* la sélection intégrée reste utilisée */ })
    return () => { cancelled = true }
  }, [tab, allStickers])

  const q = query.trim().toLowerCase()
  const visibleStickers = useMemo(
    () => (allStickers ?? STICKERS).filter((s) => !q || s.names.toLowerCase().includes(q) || s.code.includes(q)),
    [q, allStickers],
  )

  // GIF : banque servie par /api/gifs (Giphy via la clé serveur, repli
  // Commons côté serveur, repli local intégré si tout échoue).
  const [apiGifs, setApiGifs] = useState<Array<{ url: string; label: string }> | null>(null)
  const [gifLoading, setGifLoading] = useState(false)

  useEffect(() => {
    if (tab !== 'gif') return
    let cancelled = false
    const timer = setTimeout(() => {
      if (!cancelled) setGifLoading(true)
      fetch(`/api/gifs?q=${encodeURIComponent(query.trim())}&limit=36`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('gifs'))))
        .then((data: { items?: Array<{ url: string; label: string }> }) => {
          if (cancelled) return
          setApiGifs(Array.isArray(data?.items) && data.items.length > 0 ? data.items : null)
        })
        .catch(() => { if (!cancelled) setApiGifs(null) })
        .finally(() => { if (!cancelled) setGifLoading(false) })
    }, 320)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [tab, query])

  const visibleGifs = useMemo(() => {
    if (apiGifs) return apiGifs
    return GIF_ITEMS.filter((g) => !q || g.label.toLowerCase().includes(q))
  }, [apiGifs, q])

  // Stickers : vrais stickers Giphy via /api/gifs?type=stickers (repli
  // serveur Commons/GIF, puis banque Twemoji locale intégrée).
  const [apiStickers, setApiStickers] = useState<Array<{ url: string; label: string }> | null>(null)
  const [stickerLoading, setStickerLoading] = useState(false)
  const [stickerView, setStickerView] = useState<'api' | 'recent' | 'fav'>('api')
  const loadStored = (key: string): string[] => {
    try { const v = JSON.parse(window.localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] }
  }
  const [recentStickers, setRecentStickers] = useState<string[]>(() => (typeof window !== 'undefined' ? loadStored('ms-recent-stickers') : []))
  const [favStickers, setFavStickers] = useState<string[]>(() => (typeof window !== 'undefined' ? loadStored('ms-fav-stickers') : []))

  useEffect(() => {
    if (tab !== 'sticker' || stickerView !== 'api') return
    let cancelled = false
    const timer = setTimeout(() => {
      if (!cancelled) setStickerLoading(true)
      fetch(`/api/gifs?type=stickers&q=${encodeURIComponent(query.trim())}&limit=36`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('stickers'))))
        .then((data: { items?: Array<{ url: string; label: string }> }) => {
          if (cancelled) return
          setApiStickers(Array.isArray(data?.items) && data.items.length > 0 ? data.items : null)
        })
        .catch(() => { if (!cancelled) setApiStickers(null) })
        .finally(() => { if (!cancelled) setStickerLoading(false) })
    }, 320)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [tab, query, stickerView])

  // Persistance synchrone AVANT le setState : le sélecteur se démonte
  // dès le choix, une mise à jour différée serait perdue.
  const saveRecent = (url: string) => {
    const next = [url, ...recentStickers.filter((u) => u !== url)].slice(0, 24)
    try { window.localStorage.setItem('ms-recent-stickers', JSON.stringify(next)) } catch { /* stockage indisponible */ }
    setRecentStickers(next)
  }

  const toggleFav = (url: string) => {
    const next = favStickers.includes(url) ? favStickers.filter((u) => u !== url) : [url, ...favStickers].slice(0, 48)
    try { window.localStorage.setItem('ms-fav-stickers', JSON.stringify(next)) } catch { /* stockage indisponible */ }
    setFavStickers(next)
  }

  const pickStickerUrl = (url: string) => {
    saveRecent(url)
    onPick(url, 'sticker')
    onClose()
  }

  const handleEmojiClick = (data: EmojiClickData) => {
    onPick(data.emoji, 'emoji')
    onClose()
  }

  const pickSticker = (code: string) => pickStickerUrl(stickerUrl(code))

  const pickGif = (url: string) => {
    onPick(url, 'gif')
    onClose()
  }

  return (
    <div className={`${styles.wrapper} ${mode === 'reaction' ? styles.wrapperReaction : ''} ${placement === 'inline' ? styles.wrapperInline : styles.wrapperFloating}`}>
      {tab === 'emoji' ? (
        <Picker.Root
          appearance="default"
          colorScheme="light"
          className={styles.waPicker}
          emojiData={frData}
          onEmojiClick={handleEmojiClick}
          labels={{
            searchPlaceholder: t('messaging.searchEmoji', 'Rechercher un emoji'),
            searchLabel: t('messaging.searchEmoji', 'Rechercher un emoji'),
            searchClear: t('messaging.clear', 'Effacer'),
            searchResultsNone: t('messaging.noResult', 'Aucun résultat'),
            categoryNavigation: t('messaging.categories', 'Catégories'),
          }}
        >
          <Picker.CategoryNav />
          <Picker.Search />
          <Picker.Viewport>
            <Picker.List />
            <Picker.Empty />
            <Picker.Loading />
            <Picker.LoadError />
          </Picker.Viewport>
        </Picker.Root>
      ) : (
        <div className={styles.mediaPanel}>
          <div className={styles.mediaSearch}>
            <Search size={16} aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => { setQuery(e.target.value); if (tab === 'sticker' && stickerView !== 'api') setStickerView('api') }}
              placeholder={tab === 'gif' ? t('messaging.searchGif', 'Rechercher un GIF') : t('messaging.searchStickerGiphy', 'Recherchez des stickers via WhatsApp et GIPHY')}
              aria-label={tab === 'gif' ? t('messaging.searchGif', 'Rechercher un GIF') : t('messaging.searchStickerGiphy', 'Recherchez des stickers via WhatsApp et GIPHY')}
            />
          </div>
          {tab === 'sticker' ? (
            <>
              <div className={styles.gifChips} role="tablist" aria-label={t('messaging.stickerCategories', 'Catégories de stickers')}>
                <button
                  type="button"
                  className={`${styles.gifChip} ${styles.gifChipIcon} ${stickerView === 'recent' ? styles.gifChipOn : ''}`}
                  aria-pressed={stickerView === 'recent'}
                  aria-label={t('messaging.stickerRecents', 'Récents')}
                  title={t('messaging.stickerRecents', 'Récents')}
                  onClick={() => setStickerView('recent')}
                >
                  <Clock size={16} />
                </button>
                <button
                  type="button"
                  className={`${styles.gifChip} ${styles.gifChipIcon} ${stickerView === 'fav' ? styles.gifChipOn : ''}`}
                  aria-pressed={stickerView === 'fav'}
                  aria-label={t('messaging.stickerFavorites', 'Favoris')}
                  title={t('messaging.stickerFavorites', 'Favoris')}
                  onClick={() => setStickerView('fav')}
                >
                  <Star size={16} />
                </button>
                {[
                  { q: 'love', label: t('messaging.stickerChips.love', 'AMOUR') },
                  { q: 'hello', label: t('messaging.stickerChips.hello', 'SALUTATIONS') },
                  { q: 'happy', label: t('messaging.stickerChips.happy', 'JOIE') },
                  { q: 'sad', label: t('messaging.stickerChips.sad', 'TRISTE') },
                  { q: 'angry', label: t('messaging.stickerChips.angry', 'COLÈRE') },
                  { q: 'celebration', label: t('messaging.stickerChips.party', 'CÉLÉBRATION') },
                ].map((chip) => (
                  <button
                    key={chip.q}
                    type="button"
                    className={`${styles.gifChip} ${stickerView === 'api' && query.trim() === chip.q ? styles.gifChipOn : ''}`}
                    aria-pressed={stickerView === 'api' && query.trim() === chip.q}
                    onClick={() => { setStickerView('api'); setQuery(chip.q) }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              {stickerView === 'recent' ? (
                recentStickers.length > 0 ? (
                  <div className={styles.stickerGrid}>
                    {recentStickers.map((url, i) => (
                      <button key={`${url}-${i}`} type="button" className={styles.stickerItem} onClick={() => pickStickerUrl(url)} aria-label={url} title={url}>
                        <img src={url} alt="" loading="lazy" draggable={false} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className={styles.empty}>{t('messaging.noRecentSticker', 'Aucun sticker récent pour le moment')}</div>
                )
              ) : stickerView === 'fav' ? (
                favStickers.length > 0 ? (
                  <div className={styles.stickerGrid}>
                    {favStickers.map((url, i) => (
                      <button key={`${url}-${i}`} type="button" className={styles.stickerItem} onClick={() => pickStickerUrl(url)} aria-label={url} title={url}>
                        <img src={url} alt="" loading="lazy" draggable={false} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className={styles.empty}>{t('messaging.noFavoriteSticker', 'Aucun favori — clic droit sur un sticker pour l’ajouter')}</div>
                )
              ) : apiStickers && apiStickers.length > 0 ? (
                <div className={styles.stickerGrid}>
                  {apiStickers.map((s, i) => (
                    <button
                      key={`${s.url}-${i}`}
                      type="button"
                      className={`${styles.stickerApiItem} ${favStickers.includes(s.url) ? styles.favRing : ''}`}
                      onClick={() => pickStickerUrl(s.url)}
                      onContextMenu={(e) => { e.preventDefault(); toggleFav(s.url) }}
                      aria-label={s.label}
                      title={`${s.label} — ${t('messaging.favoriteHint', 'clic droit : favori')}`}
                    >
                      <img src={s.url} alt={s.label} loading="lazy" draggable={false} />
                      <small>{s.label}</small>
                    </button>
                  ))}
                </div>
              ) : visibleStickers.length > 0 ? (
                <div className={styles.stickerGrid}>
                  {visibleStickers.map((s, i) => (
                    <button
                      key={`${s.code}-${i}`}
                      type="button"
                      className={styles.stickerItem}
                      onClick={() => pickSticker(s.code)}
                      aria-label={s.names}
                      title={s.names}
                    >
                      <img src={stickerUrl(s.code)} alt="" loading="lazy" draggable={false} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className={styles.empty}>{stickerLoading ? t('messaging.loading', 'Chargement…') : t('messaging.noResult', 'Aucun résultat')}</div>
              )}
            </>
          ) : (
            <>
              <div className={styles.gifChips} role="tablist" aria-label={t('messaging.gifCategories', 'Catégories de GIF')}>
                {[
                  { q: '', label: t('messaging.gifChips.trending', 'Tendances') },
                  { q: 'funny', label: t('messaging.gifChips.funny', 'Drôle') },
                  { q: 'happy', label: t('messaging.gifChips.joy', 'Joie') },
                  { q: 'love', label: t('messaging.gifChips.love', 'Amour') },
                  { q: 'applause', label: t('messaging.gifChips.bravo', 'Bravo') },
                  { q: 'celebration', label: t('messaging.gifChips.party', 'Fête') },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className={`${styles.gifChip} ${query.trim() === chip.q ? styles.gifChipOn : ''}`}
                    aria-pressed={query.trim() === chip.q}
                    onClick={() => setQuery(chip.q)}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              {visibleGifs.length > 0 ? (
                <div className={styles.gifGrid}>
                  {visibleGifs.map((g, i) => (
                    <button
                      key={`${g.url}-${i}`}
                      type="button"
                      className={styles.gifItem}
                      onClick={() => pickGif(g.url)}
                      aria-label={g.label}
                      title={g.label}
                    >
                      <img src={g.url} alt={g.label} loading="lazy" draggable={false} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className={styles.empty}>{gifLoading ? t('messaging.loading', 'Chargement…') : t('messaging.noResult', 'Aucun résultat')}</div>
              )}
            </>
          )}
        </div>
      )}

      <div className={styles.tabs} role="tablist" aria-label={t('messaging.mediaTabs', 'Type de contenu')}>
        <button type="button" role="tab" aria-selected={tab === 'emoji'}
          className={tab === 'emoji' ? styles.tabActive : ''} onClick={() => { setTab('emoji'); setQuery('') }}>
          <Smile size={17} /> {t('messaging.emojiTab', 'Emojis')}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'gif'}
          className={tab === 'gif' ? styles.tabActive : ''} onClick={() => { setTab('gif'); setQuery('') }}>
          GIF
        </button>
        <button type="button" role="tab" aria-selected={tab === 'sticker'}
          className={tab === 'sticker' ? styles.tabActive : ''} onClick={() => { setTab('sticker'); setQuery('') }}>
          {t('messaging.stickers', 'Stickers')}
        </button>
      </div>
    </div>
  )
}
