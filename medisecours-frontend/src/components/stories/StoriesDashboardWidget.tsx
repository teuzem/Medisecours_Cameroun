'use client'

import Link from 'next/link'
import { ArrowUpRight, PenLine, Quote } from 'lucide-react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import { useAuth } from '../../hooks/useAuth'
import { STORIES_KEY, canWriteStories, type Story } from '../../lib/stories'

/** Bloc Stories inséré dans les tableaux de bord des rôles non administrateurs. */
export default function StoriesDashboardWidget() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { data } = useSWR<{ items: Story[] }>(STORIES_KEY, async (url: string) => {
    const response = await api.get(url)
    return response.data as { items: Story[] }
  }, { revalidateOnFocus: false })

  const stories = (data?.items ?? []).slice(0, 3)

  return (
    <section className="border border-[#DCE4EA] bg-white p-5 dark:border-white/10 dark:bg-[#0c1a28]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-display text-[15px] font-bold text-[#102237] dark:text-white">
            <Quote className="h-4 w-4 text-[#3085A2]" aria-hidden="true" /> {t('stories.dashboard.title')}
          </p>
          <p className="mt-1 text-[12px] text-[#6B8199] dark:text-white/60">{t('stories.dashboard.text')}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/stories" className="inline-flex items-center gap-1 border border-[#DCE4EA] px-3 py-2 text-[11px] font-semibold text-[#1A3958] hover:border-[#3085A2] dark:border-white/15 dark:text-white">
            {t('stories.allStories')} <ArrowUpRight className="h-3 w-3" />
          </Link>
          {canWriteStories(user) && (
            <Link href="/stories/me" className="inline-flex items-center gap-1 bg-[#1A3958] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#102237]">
              <PenLine className="h-3 w-3" /> {t('stories.write')}
            </Link>
          )}
        </div>
      </div>

      {stories.length === 0 ? (
        <p className="mt-4 text-[12px] text-[#8AA0B4]">{t('stories.empty')}</p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {stories.map((story) => (
            <Link key={story.id} href={`/stories/${encodeURIComponent(story.slug)}`} className="group border border-[#EAF0F4] p-3 transition hover:border-[#3085A2] dark:border-white/10">
              <p className="line-clamp-2 text-[12px] font-bold leading-5 text-[#102237] dark:text-white">{story.titre}</p>
              <p className="mt-1 truncate text-[10px] text-[#8AA0B4]">{story.auteur.fonction || story.auteur.roleLabel}</p>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
