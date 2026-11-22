'use client'

import { use, useEffect, useState } from 'react'
import { notFound } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '../../../api/axios'
import StoryDetailView from '../../../components/stories/StoryDetailView'
import type { Story } from '../../../lib/stories'

export default function StoryDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  const { t } = useTranslation()
  const [story, setStory] = useState<Story | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    api.get(`/api/stories/${encodeURIComponent(slug)}`)
      .then((response) => {
        if (!active) return
        setStory((response.data as { item: Story }).item ?? null)
      })
      .catch(() => {
        if (active) setStory(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [slug])

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-white dark:bg-[#08131f]">
        <p className="flex items-center gap-2 text-[13px] text-[#8AA0B4]"><Loader2 className="h-4 w-4 animate-spin" /> {t('stories.loading')}</p>
      </main>
    )
  }
  if (!story) notFound()

  return (
    <main className="min-h-screen bg-white dark:bg-[#08131f]">
      <StoryDetailView story={story} />
    </main>
  )
}
