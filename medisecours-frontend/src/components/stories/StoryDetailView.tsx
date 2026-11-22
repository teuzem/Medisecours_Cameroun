'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, Eye } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePhotoSrc } from '../../hooks/usePhotoSrc'
import { authorName, formatStoryDate, type Story, type TiptapNode } from '../../lib/stories'

/** Rendu sûr du document Tiptap en React : aucun HTML injecté, seuls les
 *  types de nœuds et de marques connus sont rendus. */
function renderNode(node: TiptapNode, key: string): ReactNode {
  const content = node.content?.map((child, i) => renderNode(child, `${key}-${i}`))
  const withMarks = (children: ReactNode) =>
    (node.marks ?? []).reduce<ReactNode>((acc, mark) => {
      if (mark.type === 'bold') return <strong key={key}>{acc}</strong>
      if (mark.type === 'italic') return <em key={key}>{acc}</em>
      if (mark.type === 'underline') return <u key={key}>{acc}</u>
      if (mark.type === 'strike') return <s key={key}>{acc}</s>
      if (mark.type === 'code') return <code key={key}>{acc}</code>
      if (mark.type === 'highlight') return <mark key={key} className="bg-[#FDE9B8] px-0.5">{acc}</mark>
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
    case 'paragraph':
      return <p key={key}>{content}</p>
    case 'heading': {
      const level = Number(node.attrs?.level ?? 2)
      if (level === 3) return <h3 key={key}>{content}</h3>
      if (level === 4) return <h4 key={key}>{content}</h4>
      return <h2 key={key}>{content}</h2>
    }
    case 'bulletList':
      return <ul key={key}>{content}</ul>
    case 'orderedList':
      return <ol key={key}>{content}</ol>
    case 'listItem':
      return <li key={key}>{content}</li>
    case 'taskList':
      return <ul key={key} data-type="taskList">{content}</ul>
    case 'taskItem':
      return <li key={key} data-type="taskItem">{content}</li>
    case 'blockquote':
      return <blockquote key={key}>{content}</blockquote>
    case 'codeBlock':
      return <pre key={key}><code>{node.content?.map((n) => n.text ?? '').join('')}</code></pre>
    case 'horizontalRule':
      return <hr key={key} />
    case 'hardBreak':
      return <br key={key} />
    case 'image': {
      const src = typeof node.attrs?.src === 'string' ? node.attrs.src : ''
      if (!src) return null
      // eslint-disable-next-line @next/next/no-img-element
      return <img key={key} src={src} alt={typeof node.attrs?.alt === 'string' ? node.attrs.alt : ''} loading="lazy" />
    }
    case 'table':
      return <table key={key}><tbody>{content}</tbody></table>
    case 'tableRow':
      return <tr key={key}>{content}</tr>
    case 'tableCell':
      return <td key={key}>{content}</td>
    case 'tableHeader':
      return <th key={key}>{content}</th>
    case 'youtube': {
      const src = typeof node.attrs?.src === 'string' ? node.attrs.src : ''
      if (!src) return null
      return (
        <iframe
          key={key}
          src={src}
          title="Vidéo"
          className="aspect-video w-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      )
    }
    default:
      return content ? <div key={key}>{content}</div> : null
  }
}

export default function StoryDetailView({ story }: { story: Story }) {
  const { t } = useTranslation()
  const { src: photo, onError } = usePhotoSrc(story.auteur.photoProfil)
  const date = formatStoryDate(story.publishedAt ?? story.createdAt)

  return (
    <article className="mx-auto w-full max-w-[900px] px-5 py-10 sm:px-8 sm:py-14">
      <Link href="/stories" className="inline-flex items-center gap-2 text-[12px] font-semibold text-[#3085A2] hover:underline">
        <ArrowLeft className="h-4 w-4" /> {t('stories.backToStories')}
      </Link>

      <header className="mt-8 border-b border-[#DCE4EA] pb-8 dark:border-white/10">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#E33745]">{story.auteur.roleLabel}</p>
        <h1 className="mt-3 font-display text-[1.9rem] font-extrabold leading-[1.15] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2.7rem]">
          {story.titre}
        </h1>
        {story.resume && (
          <p className="mt-4 text-[15px] leading-7 text-[#35506B] dark:text-white/75 sm:text-[17px]">{story.resume}</p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" onError={onError} className="h-11 w-11 rounded-full border border-[#DCE4EA] object-cover" />
          ) : (
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EAF5F8] font-display text-[15px] font-bold text-[#3085A2]">
              {authorName(story.auteur).slice(0, 1)}
            </span>
          )}
          <div>
            <p className="text-[13px] font-bold text-[#102237] dark:text-white">{authorName(story.auteur)}</p>
            <p className="text-[11px] text-[#8AA0B4]">
              {story.auteur.fonction || story.auteur.roleLabel}
              {date ? ` · ${t('stories.publishedAt')} ${date}` : ''}
              {typeof story.vues === 'number' ? ` · ${story.vues} ${t('stories.views')}` : ''}
            </p>
          </div>
          <Eye className="ml-auto h-4 w-4 text-[#8AA0B4]" aria-hidden="true" />
        </div>
      </header>

      {story.couverture && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={story.couverture} alt="" className="mt-8 max-h-[420px] w-full border border-[#DCE4EA] object-cover" />
      )}

      <div className="story-prose mt-10">
        {story.contenu?.content?.map((node, i) => renderNode(node, `node-${i}`))}
      </div>
    </article>
  )
}
