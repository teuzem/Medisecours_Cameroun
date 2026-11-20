'use client'

import { Pause, Play, RotateCcw } from 'lucide-react'

/** Commandes communes des démos : étapes cliquables, pause/reprise, replay. */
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
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#EAEFF3] bg-white/85 px-4 py-3 dark:border-white/10 dark:bg-white/[0.04]">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {labels.map((label, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onStep(i)}
            aria-current={step === i ? 'step' : undefined}
            aria-label={`${stepLabel} ${i + 1} ${ofLabel} ${labels.length} : ${label}`}
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 ${
              step === i
                ? 'bg-[#102237] text-white dark:bg-mint-400 dark:text-[#0B1A33]'
                : 'text-[#6B8199] hover:bg-[#EDF4F7] hover:text-[#102237] dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${step === i ? 'bg-white dark:bg-[#0B1A33]' : 'bg-[#B9C9D6]'}`} />
            {label}
          </button>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onToggle}
          aria-label={playing ? pauseLabel : playLabel}
          title={playing ? pauseLabel : playLabel}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE6EE] bg-white text-[#1A3958] transition hover:border-[#3085A2] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 dark:border-white/15 dark:bg-white/5 dark:text-white"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={onReplay}
          aria-label={replayLabel}
          title={replayLabel}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DCE6EE] bg-white text-[#1A3958] transition hover:border-[#3085A2] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3085A2]/40 dark:border-white/15 dark:bg-white/5 dark:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
