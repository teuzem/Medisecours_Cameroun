'use client'

import { Pause, Play, RotateCcw } from 'lucide-react'

/** Commandes partagées des deux démos : étapes cliquables, lecture, reprise
 *  et retour au début. La barre supérieure montre la progression réelle. */
export default function DemoControls({
  step,
  labels,
  playing,
  onToggle,
  onReplay,
  onStep,
  pauseLabel,
  playLabel,
  replayLabel,
  stepLabel,
  ofLabel,
  tone = 'geo',
}: {
  step: number
  labels: string[]
  playing: boolean
  onToggle: () => void
  onReplay: () => void
  onStep: (index: number) => void
  pauseLabel: string
  playLabel: string
  replayLabel: string
  stepLabel: string
  ofLabel: string
  tone?: 'sos' | 'geo' | 'teleconsult' | 'chat' | 'maternity' | 'notifications'
}) {
  const total = labels.length
  const progression = total > 0 ? ((step + 1) / total) * 100 : 0

  return (
    <div className="border-t border-[#EAEFF3] bg-white px-4 py-3 dark:border-white/10 dark:bg-white/[0.03] sm:px-5">
      <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#EDF2F5] dark:bg-white/10" aria-hidden="true">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-out ${tone === 'sos' ? 'bg-[#E33745]' : 'bg-[#3085A2]'}`}
          style={{ width: `${progression}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {labels.map((label, index) => {
            const actif = step === index
            return (
              <button
                key={`${label}-${index}`}
                type="button"
                onClick={() => onStep(index)}
                aria-current={actif ? 'step' : undefined}
                aria-label={`${stepLabel} ${index + 1} ${ofLabel} ${total} : ${label}`}
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 sm:text-[11px] ${
                  actif
                    ? 'bg-[#102237] text-white dark:bg-mint-400 dark:text-[#0B1A33]'
                    : 'text-[#6B8199] hover:bg-[#EDF4F7] hover:text-[#102237] dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${actif ? 'bg-white dark:bg-[#0B1A33]' : 'bg-[#B9C9D6] dark:bg-white/30'}`}
                  aria-hidden="true"
                />
                {label}
              </button>
            )
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggle}
            aria-label={playing ? pauseLabel : playLabel}
            title={playing ? pauseLabel : playLabel}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE6EE] bg-white text-[#1A3958] transition hover:border-[#3085A2] hover:bg-[#F3F9FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
          >
            {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={onReplay}
            aria-label={replayLabel}
            title={replayLabel}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE6EE] bg-white text-[#1A3958] transition hover:border-[#3085A2] hover:bg-[#F3F9FB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
