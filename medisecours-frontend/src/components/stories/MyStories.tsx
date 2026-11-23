'use client'

import { useState } from 'react'
import Link from 'next/link'
import { PenLine, Trash2 } from 'lucide-react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import StoryCard from './StoryCard'
import StoryEditor from './StoryEditor'
import StoriesBreadcrumb from './StoriesBreadcrumb'
import { useAuth } from '../../hooks/useAuth'
import { MY_STORIES_KEY, canWriteStories, type Story } from '../../lib/stories'

export default function MyStories() {
  const { t } = useTranslation()
  const { user, mounted } = useAuth()
  const [editing, setEditing] = useState(false)
  const [current, setCurrent] = useState<Story | null>(null)
  const { data, isLoading, mutate } = useSWR<{ items: Story[] }>(canWriteStories(user) ? MY_STORIES_KEY : null, async (url: string) => {
    const response = await api.get(url)
    return response.data as { items: Story[] }
  })
  const stories = data?.items ?? []

  if (!mounted) return null

  if (!user) {
    return (
      <main className="min-h-screen bg-white dark:bg-[#08131f]">
        <StoriesBreadcrumb current={t('stories.myStories')} sectionHref="/stories" />
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-5 text-center">
          <p className="text-[15px] text-[#35506B] dark:text-white/75">{t('stories.loginRequired')}</p>
          <Link href="/login" className="bg-[#1A3958] px-5 py-3 text-[13px] font-bold text-white">{t('visitor.landing.v3.hero.ctaPrimary')}</Link>
        </div>
      </main>
    )
  }

  if (!canWriteStories(user)) {
    return (
      <main className="min-h-screen bg-white dark:bg-[#08131f]">
        <StoriesBreadcrumb current={t('stories.myStories')} sectionHref="/stories" />
        <div className="flex min-h-[60vh] items-center justify-center px-5 text-center">
          <p className="text-[15px] text-[#B3261E]">{t('stories.adminForbidden')}</p>
        </div>
      </main>
    )
  }

  const remove = async (story: Story) => {
    if (!window.confirm(t('stories.confirmDelete'))) return
    await api.delete(`/api/stories/${story.id}`)
    if (current?.id === story.id) {
      setCurrent(null)
      setEditing(false)
    }
    void mutate()
  }

  return (
    <main className="min-h-screen bg-[var(--color-ms-50)] pb-16 dark:bg-[#08131f]">
      <StoriesBreadcrumb current={t('stories.myStories')} sectionHref="/stories" />
      <section className="border-b border-[#E7E4DD] bg-white px-5 py-10 dark:border-white/10 dark:bg-[#0a1622] sm:px-8 lg:px-14">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#3085A2] dark:text-mint-300">{t('stories.eyebrow')}</p>
            <h1 className="mt-2 font-display text-[1.8rem] font-extrabold tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2.3rem]">
              {t('stories.myStories')}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => { setCurrent(null); setEditing(true) }}
            className="inline-flex items-center gap-2 bg-[#1A3958] px-4 py-2.5 text-[13px] font-bold text-white hover:bg-[#102237]"
          >
            <PenLine className="h-4 w-4" /> {t('stories.newStory')}
          </button>
        </div>
      </section>

      <section className="mx-auto mt-8 max-w-[1200px] px-5 sm:px-8 lg:px-14">
        {editing && (
          <StoryEditor
            story={current}
            onCancel={() => { setEditing(false); setCurrent(null) }}
            onSaved={(story) => {
              setCurrent(story)
              void mutate()
            }}
          />
        )}

        <h2 className="mt-10 font-display text-[16px] font-bold text-[#102237] dark:text-white">{t('stories.myStories')}</h2>
        {isLoading && <p className="py-8 text-[13px] text-[#8AA0B4]">{t('stories.loading')}</p>}
        {!isLoading && stories.length === 0 && <p className="py-8 text-[13px] text-[#8AA0B4]">{t('stories.dashboard.empty')}</p>}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stories.map((story) => (
            <div key={story.id} className="relative">
              <StoryCard story={story} compact />
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => { setCurrent(story); setEditing(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                  className="flex-1 border border-[#DCE4EA] px-3 py-2 text-[11px] font-semibold text-[#1A3958] hover:border-[#3085A2]"
                >
                  {t('stories.editStory')}
                </button>
                <button
                  type="button"
                  onClick={() => void remove(story)}
                  className="inline-flex items-center gap-1 border border-[#F0CFCF] px-3 py-2 text-[11px] font-semibold text-[#B3261E]"
                >
                  <Trash2 className="h-3 w-3" /> {t('stories.deleteStory')}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}

