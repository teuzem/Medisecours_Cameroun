'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  Clock3,
  Eye,
  HeartPulse,
  Link2,
  Printer,
  Quote,
  Share2,
  Stethoscope,
  UserRound,
} from 'lucide-react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import { usePhotoSrc } from '../../hooks/usePhotoSrc'
import { authorName, formatStoryDate, type Story, type TiptapNode } from '../../lib/stories'
import { WhatsAppGlyph, XGlyph } from './ShareGlyphs'
import StoriesBreadcrumb from './StoriesBreadcrumb'
import StoryCard from './StoryCard'

function renderNode(node: TiptapNode, key: string): ReactNode {
  const content = node.content?.map((child, i) => renderNode(child, `${key}-${i}`))
  const withMarks = (children: ReactNode) =>
    (node.marks ?? []).reduce<ReactNode>((acc, mark) => {
      if (mark.type === 'bold') return <strong key={key}>{acc}</strong>
      if (mark.type === 'italic') return <em key={key}>{acc}</em>
      if (mark.type === 'underline') return <u key={key}>{acc}</u>
      if (mark.type === 'strike') return <s key={key}>{acc}</s>
      if (mark.type === 'code') return <code key={key}>{acc}</code>
      if (mark.type === 'highlight') return <mark key={key} className="bg-[#FDE68A] px-0.5">{acc}</mark>
      if (mark.type === 'link') {
        const href = typeof mark.attrs?.href === 'string' ? mark.attrs.href : '#'
        return <a key={key} href={href} target="_blank" rel="noopener noreferrer">{acc}</a>
      }
      if (mark.type === 'textStyle' && typeof mark.attrs?.color === 'string') {
        return <span key={key} style={{ color: mark.attrs.color }}>{acc}</span>
      }
      return acc
    }, children)

  if (node.type === 'text') return withMarks(node.text ?? '')
  switch (node.type) {
    case 'paragraph': return <p key={key}>{content}</p>
    case 'heading': {
      const level = Number(node.attrs?.level ?? 2)
      if (level === 1) return <h1 key={key}>{content}</h1>
      if (level === 3) return <h3 key={key}>{content}</h3>
      return <h2 key={key}>{content}</h2>
    }
    case 'bulletList': return <ul key={key}>{content}</ul>
    case 'orderedList': return <ol key={key}>{content}</ol>
    case 'listItem': return <li key={key}>{content}</li>
    case 'taskList': return <ul key={key} data-type="taskList">{content}</ul>
    case 'taskItem': return <li key={key} data-type="taskItem">{content}</li>
    case 'blockquote': return <blockquote key={key}>{content}</blockquote>
    case 'codeBlock': return <pre key={key}><code>{node.content?.map((n) => n.text ?? '').join('')}</code></pre>
    case 'horizontalRule': return <hr key={key} />
    case 'hardBreak': return <br key={key} />
    case 'image': {
      const src = typeof node.attrs?.src === 'string' ? node.attrs.src : ''
      if (!src) return null
      // eslint-disable-next-line @next/next/no-img-element
      return <img key={key} src={src} alt={typeof node.attrs?.alt === 'string' ? node.attrs.alt : ''} loading="lazy" />
    }
    case 'table': return <table key={key}><tbody>{content}</tbody></table>
    case 'tableRow': return <tr key={key}>{content}</tr>
    case 'tableCell': return <td key={key}>{content}</td>
    case 'tableHeader': return <th key={key}>{content}</th>
    case 'youtube': {
      const src = typeof node.attrs?.src === 'string' ? node.attrs.src : ''
      if (!src) return null
      return <iframe key={key} src={src} title="Vidéo" className="aspect-video w-full border-0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
    }
    default: return content ? <div key={key}>{content}</div> : null
  }
}

const roleIcon = (type?: string) => {
  if (type === 'medecin') return Stethoscope
  if (type === 'personnelsante' || type === 'personnel') return HeartPulse
  if (type === 'etablissementmanager' || type === 'etablissement') return Building2
  return UserRound
}

export default function StoryDetailView({ story }: { story: Story }) {
  const { t } = useTranslation()
  const { src: photo, onError } = usePhotoSrc(story.auteur.photoProfil)
  const [progress, setProgress] = useState(0)
  const [copied, setCopied] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const date = formatStoryDate(story.publishedAt ?? story.createdAt)
  const RoleIcon = roleIcon(story.auteur.type)

  useEffect(() => {
    setShareUrl(window.location.href)
  }, [])

  useEffect(() => {
    const onScroll = () => {
      const height = document.documentElement.scrollHeight - window.innerHeight
      setProgress(height > 0 ? Math.min(100, (window.scrollY / height) * 100) : 0)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const { data: relatedData } = useSWR<{ items: Story[] }>('/api/stories?limit=8', async (url: string) => {
    const response = await api.get(url)
    return response.data as { items: Story[] }
  }, { revalidateOnFocus: false })
  const related = useMemo(() => (relatedData?.items ?? []).filter((s) => s.id !== story.id).slice(0, 3), [relatedData, story.id])

  const words = (story.contenu?.content ?? []).reduce((sum, node) => {
    const walk = (n: TiptapNode): number => (n.text ? n.text.split(/\s+/).length : 0) + (n.content ?? []).reduce((a, c) => a + walk(c), 0)
    return sum + walk(node)
  }, 0)
  const readTime = Math.max(1, Math.round(words / 220))

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* navigateur non sécurisé */ }
  }
  const nativeShare = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: story.titre, text: story.resume ?? undefined, url: shareUrl }) } catch { /* annulé */ }
    } else setShareOpen((o) => !o)
  }
  const encoded = encodeURIComponent(shareUrl)
  const text = encodeURIComponent(`${story.titre} — ${story.resume ?? ''}`)

  return (
    <article className="story-detail">
      <StoriesBreadcrumb current={story.titre} sectionHref="/stories" />
      <div className="story-progress" style={{ width: `${progress}%` }} aria-hidden="true" />

      {/* ===== Hero plein écran ===== */}
      <header className="story-hero">
        {story.couverture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={story.couverture} alt="" className="story-hero-image" />
        ) : (
          <div className="story-hero-fallback" aria-hidden="true">
            <span className="story-hero-glyph">+</span>
          </div>
        )}
        <div className="story-hero-veil" aria-hidden="true" />
        <div className="story-hero-content">
          <div className="story-hero-top flex flex-wrap items-center gap-2">
            <Link href="/stories" className="story-hero-back"><ArrowLeft className="h-4 w-4" /> {t('stories.backToStories')}</Link>
            <span className="story-hero-badge"><RoleIcon className="h-3.5 w-3.5" /> {story.auteur.roleLabel}</span>
          </div>
          <h1 className="story-hero-title">{story.titre}</h1>
          {story.resume && <p className="story-hero-lead">{story.resume}</p>}
          <div className="story-hero-author">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" onError={onError} className="h-11 w-11 rounded-full border-2 border-white/70 object-cover" />
            ) : (
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 font-display text-[15px] font-bold text-white">{authorName(story.auteur).slice(0, 1)}</span>
            )}
            <div className="min-w-0">
              <p className="truncate text-[13px] font-bold text-white">{authorName(story.auteur)}</p>
              <p className="truncate text-[11px] text-white/70">{story.auteur.fonction || story.auteur.roleLabel}</p>
            </div>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-3 text-[11px] text-white/80">
              {date && <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> {date}</span>}
              <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> {story.vues ?? 0}</span>
              <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> {readTime} min</span>
            </div>
          </div>
        </div>
        <span className="story-hero-scroll" aria-hidden="true"><ArrowRight className="h-4 w-4 rotate-90" /></span>
      </header>

      {/* ===== Corps de lecture ===== */}
      <div className="story-reading">
        <aside className="story-share-rail">
          <span className="story-rail-label">Partager</span>
          <button type="button" onClick={() => void nativeShare()} aria-label="Partager" title="Partager"><Share2 className="h-4 w-4" /></button>
          <button type="button" onClick={() => void copyLink()} aria-label="Copier le lien" title="Copier le lien">{copied ? <Check className="h-4 w-4 text-[#2F8663]" /> : <Link2 className="h-4 w-4" />}</button>
          <a href={`https://wa.me/?text=${text}%20${encoded}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" title="WhatsApp"><WhatsAppGlyph className="h-4 w-4" /></a>
          <a href={`https://twitter.com/intent/tweet?text=${text}&url=${encoded}`} target="_blank" rel="noreferrer" aria-label="X" title="X"><XGlyph className="h-4 w-4" /></a>
          <button type="button" onClick={() => window.print()} aria-label="Imprimer" title="Imprimer"><Printer className="h-4 w-4" /></button>
        </aside>

        <div className="story-article">
          <div className="story-article-mark"><Quote className="h-6 w-6" /></div>
          <div className="story-prose">
            {story.contenu?.content?.map((node, i) => renderNode(node, `node-${i}`))}
          </div>

          {copied && <p className="mt-8 text-[12px] font-semibold text-[#2F8663]">Lien copié dans le presse-papier.</p>}
          {shareOpen && (
            <div className="story-share-mobile">
              <button type="button" onClick={() => void copyLink()}><Link2 className="h-4 w-4" /> Copier le lien</button>
              <a href={`https://wa.me/?text=${text}%20${encoded}`} target="_blank" rel="noreferrer"><WhatsAppGlyph className="h-4 w-4" /> WhatsApp</a>
              <a href={`https://twitter.com/intent/tweet?text=${text}&url=${encoded}`} target="_blank" rel="noreferrer"><XGlyph className="h-4 w-4" /> X</a>
            </div>
          )}

          <section className="story-author-card">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" onError={onError} className="h-14 w-14 rounded-full border border-[#DCE4EA] object-cover" />
            ) : (
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#EAF5F8] font-display text-[18px] font-bold text-[#3085A2]">{authorName(story.auteur).slice(0, 1)}</span>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#3085A2]">{t('stories.by')}</p>
              <p className="mt-1 font-display text-[16px] font-bold text-[#102237] dark:text-white">{authorName(story.auteur)}</p>
              <p className="text-[12px] text-[#6B8199]">{story.auteur.fonction || story.auteur.roleLabel}</p>
            </div>
            <Link href={`/stories?role=${story.auteur.type === 'medecin' ? 'medecin' : story.auteur.type === 'personnelsante' ? 'personnel' : story.auteur.type === 'etablissementmanager' ? 'etablissement' : 'patient'}`} className="story-author-link">
              Voir ses témoignages <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </section>
        </div>
      </div>

      {related.length > 0 && (
        <section className="story-related">
          <div className="mx-auto max-w-[1160px] px-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#E33745]">À lire aussi</p>
                <h2 className="mt-2 font-display text-[1.5rem] font-extrabold tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem]">D’autres histoires, d’autres vies</h2>
              </div>
              <Link href="/stories" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#3085A2]">Tous les témoignages <ArrowRight className="h-4 w-4" /></Link>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => <StoryCard key={item.id} story={item} />)}
            </div>
          </div>
        </section>
      )}
    </article>
  )
}
