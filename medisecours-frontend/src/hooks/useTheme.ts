import { useEffect, useSyncExternalStore } from 'react'

export const THEME_KEY = 'medisecours_theme'
export const THEME_EVENT = 'medisecours-theme-change'

function subscribeTheme(onChange: () => void) {
  if (typeof window === 'undefined') return () => {}

  window.addEventListener('storage', onChange)
  window.addEventListener(THEME_EVENT, onChange)

  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(THEME_EVENT, onChange)
  }
}

/**
 * Certains contextes (mode privé, WebView, cookies bloqués) exposent un
 * `window` mais refusent l'accès à `localStorage` avec une SecurityError.
 * useSyncExternalStore appellant ce snapshot pendant le rendu, une seule
 * lecture non protégée fait planter toute la page.
 */
function readTheme(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(THEME_KEY)
  } catch {
    return null
  }
}

function writeTheme(value: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(THEME_KEY, value)
  } catch {
    // Le thème reste appliqué pour la session en cours, sans persistance.
  }
}

function getThemeSnapshot() {
  return readTheme() === 'dark'
}

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
}

export function useTheme() {
  const dark = useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => false)

  useEffect(() => {
    applyTheme(dark)
  }, [dark])

  const toggleTheme = () => {
    const next = !dark
    writeTheme(next ? 'dark' : 'light')
    applyTheme(next)
    window.dispatchEvent(new Event(THEME_EVENT))
  }

  return { dark, toggleTheme }
}
