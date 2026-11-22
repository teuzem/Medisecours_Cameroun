'use client'

import Link from 'next/link'
import { PenLine, Loader2 } from 'lucide-react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import StoryCard from '../../components/stories/StoryCard'
import { useAuth } from '../../hooks/useAuth'
import { STORIES_KEY, canWriteStories, type Story } from '../../lib/stories'

export default function StoriesPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { data, isLoading, error } = useSWR<{ items: Story[]; total: number }>(STORIES_KEY, async (url: string) => {
    const response = await api.get(url)
    return response.data as { items: Story[]; total: number }
  }, { revalidateOnFocus: false })

  const stories = data?.items ?? []

  return (
    <main className="ms-page min-h-screen bg-[var(--color-ms-50)] pb-16 dark:bg-[#08131f]">
      <section className="border-b border-[#E7E4DD] bg-white px-5 py-12 dark:border-white/10 dark:bg-[#0a1622] sm:px-8 sm:py-16 lg:px-14">
        <div className="mx-auto max-w-[1100px] text-center">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#3085A2] dark:text-mint-300 sm:text-[11px]">
            {t('stories.eyebrow')}
          </p>
          <h1 className="mt-4 font-display text-[1.9rem] font-extrabold leading-[1.12] tracking-[-0.035em] text-[#102237] dark:text-white sm:text-[3rem] xl:text-[3.6rem]">
            {t('stories.titleTop')} <span className="text-[#E33745] dark:text-rose-300">{t('stories.titleMiddle')}</span>{' '}
            <span className="text-[#3085A2] dark:text-mint-300">{t('stories.titleAccent')}</span>
          </h1>
          <p className="mx-auto mt-6 max-w-[820px] hyphens-auto text-justify text-[0.95rem] leading-[1.75] text-[#35506B] dark:text-white/75 sm:text-[1.1rem]">
            {t('stories.intro')}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {canWriteStories(user) && (
              <Link href="/stories/me" className="inline-flex items-center gap-2 bg-[#1A3958] px-5 py-3 text-[13px] font-bold text-white hover:bg-[#102237]">
                <PenLine className="h-4 w-4" /> {t('stories.write')}
              </Link>
            )}
            <Link href="/" className="border border-[#D2D9E4] px-5 py-3 text-[13px] font-semibold text-[#1A3958] hover:border-[#3085A2] dark:border-white/15 dark:text-white">
              MediSecours+
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto mt-10 max-w-[1320px] px-5 sm:px-8 lg:px-14">
        {isLoading && (
          <p className="flex items-center justify-center gap-2 py-16 text-[13px] text-[#8AA0B4]">
            <Loader2 className="h-4 w-4 animate-spin" /> {t('stories.loading')}
          </p>
        )}
        {error && <p className="py-16 text-center text-[13px] text-[#B3261E]">{t('stories.error')}</p>}
        {!isLoading && !error && stories.length === 0 && (
          <p className="py-16 text-center text-[13px] text-[#8AA0B4]">{t('stories.empty')}</p>
        )}
        {stories.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {stories.map((story) => <StoryCard key={story.id} story={story} />)}
          </div>
        )}
      </section>
    </main>
  )
}
