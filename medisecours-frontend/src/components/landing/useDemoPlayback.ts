'use client'

import { useCallback, useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

/**
 * Lecture automatique d'une démonstration, avec pause, reprise et retour au
 * début. Le choix manuel d'une étape arrête la lecture pour laisser le temps
 * de lire. Quand l'utilisateur préfère moins d'animations, on affiche
 * directement le dernier état, sans lancer de défilement.
 */
export function useDemoPlayback(steps: number, duree = 4600) {
  const reduced = Boolean(useReducedMotion())
  const dernier = Math.max(steps - 1, 0)
  const [step, setStep] = useState(() => (reduced ? dernier : 0))
  const [playing, setPlaying] = useState(!reduced)

  useEffect(() => {
    if (!reduced) return
    setStep(dernier)
    setPlaying(false)
  }, [reduced, dernier])

  useEffect(() => {
    if (!playing || reduced || steps <= 1) return
    const id = window.setTimeout(() => setStep((s) => (s + 1) % steps), duree)
    return () => window.clearTimeout(id)
  }, [step, playing, steps, duree, reduced])

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) setPlaying(false)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  const selectStep = useCallback(
    (index: number) => {
      setStep(Math.min(Math.max(index, 0), steps - 1))
      setPlaying(false)
    },
    [steps],
  )

  const toggle = useCallback(() => setPlaying((p) => !p), [])

  const replay = useCallback(() => {
    setStep(0)
    setPlaying(!reduced)
  }, [reduced])

  return { step, selectStep, playing, toggle, replay }
}
