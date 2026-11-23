'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Quote } from 'lucide-react'
import useSWR from 'swr'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import { usePhotoSrc } from '../../hooks/usePhotoSrc'
import { STORIES_KEY, authorName, type Story } from '../../lib/stories'

function StorySlide({ story }: { story: Story }) {
  const { src: photo, onError } = usePhotoSrc(story.auteur.photoProfil)
  const { t } = useTranslation()

  return (
    <motion.div
      key={story.slug}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.45 }}
      className="mx-auto flex w-full max-w-[1100px] flex-col items-center px-5 text-center sm:px-8"
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" onError={onError} className="h-16 w-16 rounded-full border border-[#DCE4EA] object-cover shadow-sm" />
      ) : (
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF5F8] font-display text-[22px] font-bold text-[#3085A2]">
          {authorName(story.auteur).slice(0, 1)}
        </span>
      )}
      <Quote className="mt-5 h-5 w-5 text-[#3085A2]" aria-hidden="true" />
      <blockquote className="mt-3 text-balance font-display text-[17px] font-medium leading-[1.45] tracking-[-0.02em] text-[#35506B] dark:text-white/80 sm:text-[22px] lg:text-[26px]">
        « {story.resume || story.extrait || story.titre} »
      </blockquote>
      <p className="mt-6 text-[13px] text-[#35506B] dark:text-white/70">
        <strong className="font-bold text-[#102237] dark:text-white">{authorName(story.auteur)}</strong>
        {story.auteur.fonction || story.auteur.roleLabel ? ` · ${story.auteur.fonction || story.auteur.roleLabel}` : ''}
      </p>
      <Link
        href={`/stories/${encodeURIComponent(story.slug)}`}
        className="mt-4 inline-flex items-center gap-1 text-[13px] font-bold text-[#3085A2] underline-offset-4 hover:underline dark:text-mint-300"
      >
        {t('stories.readStory')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </motion.div>
  )
}

/** Carrousel de témoignages de la page d'accueil, inspiré du bloc Stripe :
 *  citation centrée, avatar, identité de l'auteur et lien vers l'histoire. */
export default function StoriesCarousel() {
  const { t } = useTranslation()
  const { data, isLoading } = useSWR<{ items: Story[]; total: number }>(STORIES_KEY, async (url: string) => {
    const response = await api.get(url)
    return response.data as { items: Story[]; total: number }
  }, { revalidateOnFocus: false })

  const stories = data?.items ?? []
  const [index, setIndex] = useState(0)
  const go = useCallback((direction: number) => {
    if (stories.length === 0) return
    setIndex((current) => (current + direction + stories.length) % stories.length)
  }, [stories.length])

  useEffect(() => {
    if (stories.length < 2) return
    const id = setInterval(() => go(1), 8000)
    return () => clearInterval(id)
  }, [stories.length, go])

  useEffect(() => {
    if (index >= stories.length) setIndex(0)
  }, [index, stories.length])

  return (
    <section className="border-t border-[#E7E4DD] bg-white py-12 dark:border-white/10 dark:bg-[#08131f] sm:py-16" aria-label={t('stories.ariaLabel')}>
      <div className="mx-auto max-w-[1320px]">
        <div className="text-center">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#3085A2] dark:text-mint-300 sm:text-[11px]">
            {t('stories.eyebrow')}
          </p>
          <h2 className="mt-0 font-display text-[clamp(19px,5.4vw,24px)] font-extrabold leading-[1.18] tracking-[-0.03em] text-[#102237] dark:text-white sm:text-[2rem] xl:text-[2.5rem]">
            {t('stories.titleTop')} <span className="text-[#E33745] dark:text-rose-300">{t('stories.titleMiddle')}</span> <span className="text-[#3085A2] dark:text-mint-300">{t('stories.titleAccent')}</span>
          </h2>
          <p className="mx-auto mt-3 max-w-[780px] hyphens-auto text-justify text-[13px] leading-6 text-[#35506B] dark:text-white/70 sm:text-[15px] xl:text-center">
            {t('stories.intro')}
          </p>
        </div>

        <div className="relative mt-9 min-h-[330px] border-y border-[#EFF3F6] py-8 dark:border-white/10 sm:min-h-[360px]">
          {isLoading && <p className="text-center text-[13px] text-[#8AA0B4]">{t('stories.loading')}</p>}
          {!isLoading && stories.length === 0 && <p className="text-center text-[13px] text-[#8AA0B4]">{t('stories.empty')}</p>}
          {stories.length > 0 && (
            <AnimatePresence mode="wait">
              <StorySlide story={stories[index] ?? stories[0]} />
            </AnimatePresence>
          )}
          {stories.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label={t('stories.prev')}
                className="absolute left-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center border border-[#DCE4EA] bg-white text-[#1A3958] transition hover:border-[#3085A2] dark:border-white/15 dark:bg-white/5 dark:text-white sm:left-3"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label={t('stories.next')}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center border border-[#DCE4EA] bg-white text-[#1A3958] transition hover:border-[#3085A2] dark:border-white/15 dark:bg-white/5 dark:text-white sm:right-3"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        {stories.length > 1 && (
          <div className="mt-5 flex items-center justify-center gap-1.5" aria-hidden="true">
            {stories.slice(0, 20).map((story, i) => (
              <button
                key={story.id}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={story.titre}
                className={`h-1.5 rounded-full transition-all ${i === index ? 'w-6 bg-[#3085A2]' : 'w-1.5 bg-[#CBD9E2]'}`}
              />
            ))}
          </div>
        )}

        <div className="mt-8 text-center">
          <Link href="/stories" className="inline-flex items-center gap-2 border border-[#1A3958] px-5 py-2.5 text-[13px] font-bold text-[#1A3958] transition hover:bg-[#1A3958] hover:text-white dark:border-white/25 dark:text-white dark:hover:bg-white dark:hover:text-[#102237]">
            {t('stories.allStories')} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}
