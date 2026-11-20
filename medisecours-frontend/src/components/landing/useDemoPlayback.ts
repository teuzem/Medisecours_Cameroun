'use client'

import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

/** Lecture automatique d'une démo, avec pause, reprise, replay et
 *  respect de prefers-reduced-motion (on affiche alors l'état final). */
export function useDemoPlayback(steps: number, duree = 4600) {
  const reduced = Boolean(useReducedMotion())
  const [step, setStep] = useState(reduced ? steps - 1 : 0)
  const [playing, setPlaying] = useState(!reduced)

  useEffect(() => {
    if (reduced) {
      setStep(steps - 1)
      setPlaying(false)
    }
  }, [reduced, steps])

  useEffect(() => {
    if (!playing || reduced) return
    const id = setTimeout(() => setStep((s) => (s + 1) % steps), duree)
    return () => clearTimeout(id)
  }, [step, playing, steps, duree, reduced])

  return {
    step,
    setStep,
    playing,
    toggle: () => setPlaying((p) => !p),
    replay: () => {
      setStep(0)
      setPlaying(true)
    },
  }
}
