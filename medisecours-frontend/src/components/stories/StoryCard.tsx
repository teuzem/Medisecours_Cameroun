'use client'

import Link from 'next/link'
import { ArrowUpRight, Eye } from 'lucide-react'
import { usePhotoSrc } from '../../hooks/usePhotoSrc'
import { authorName, formatStoryDate, type Story } from '../../lib/stories'

/** Carte utilisée sur la page /stories et dans les widgets de tableau de bord. */
export default function StoryCard({ story, compact = false }: { story: Story; compact?: boolean }) {
  const { src: photo, onError } = usePhotoSrc(story.auteur.photoProfil)
  const date = formatStoryDate(story.publishedAt ?? story.createdAt)

  return (
    <Link
      href={`/stories/${encodeURIComponent(story.slug)}`}
      className="group flex h-full flex-col border border-[#DCE4EA] bg-white transition hover:border-[#3085A2] dark:border-white/10 dark:bg-[#0c1a28]"
    >
      {story.couverture && !compact && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={story.couverture} alt="" className="h-40 w-full object-cover" loading="lazy" />
      )}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center gap-2">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" onError={onError} className="h-8 w-8 rounded-full border border-[#DCE4EA] object-cover" />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF5F8] text-[11px] font-bold text-[#3085A2]">
              {authorName(story.auteur).slice(0, 1)}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-[12px] font-bold text-[#102237] dark:text-white">{authorName(story.auteur)}</p>
            <p className="truncate text-[10px] text-[#8AA0B4]">
              {story.auteur.fonction || story.auteur.roleLabel}
            </p>
          </div>
        </div>
        <h3 className={`mt-3 font-display font-bold leading-snug tracking-[-0.02em] text-[#102237] dark:text-white ${compact ? 'text-[14px]' : 'text-[17px]'}`}>
          {story.titre}
        </h3>
        <p className="mt-2 line-clamp-3 text-[12px] leading-5 text-[#35506B] dark:text-white/65">
          {story.resume || story.extrait}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-[11px] text-[#8AA0B4]">
          <span>{date}</span>
          <span className="inline-flex items-center gap-2 font-semibold text-[#3085A2]">
            {typeof story.vues === 'number' && <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" />{story.vues}</span>}
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  )
}
