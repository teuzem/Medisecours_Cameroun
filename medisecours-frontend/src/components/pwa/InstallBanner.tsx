'use client'

/* Bandeau d'ajout à l'écran d'accueil. Textes courts, sans jargon, alignés
   sur la page d'accueil. Sur iOS, on guide avec les vrais noms du menu Safari. */

import { useCallback, useEffect, useState } from 'react'
import { Check, Plus, Share, X } from 'lucide-react'
import styles from './InstallBanner.module.css'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type Prefs = { dismissedAt: number | null; dismissCount: number; hiddenForever: boolean }
type Copy = {
  label: string
  title: string
  text: string
  cta: string
  later: string
  close: string
  guideTitle: string
  guideText: string
  step1: string
  step2: string
  step3: string
  note: string
  done: string
  cancel: string
}

const KEY = 'medisecours.install-banner.prefs.v1'
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_DISMISS = 2

const COPY: Record<'fr' | 'en', Copy> = {
  fr: {
    label: 'Ajouter MediSecours+ à votre téléphone',
    title: 'MediSecours+ sur votre téléphone',
    text: "Le SOS, les premiers soins et votre dossier médical s'ouvrent en plein écran.",
    cta: "Ajouter à l'écran d'accueil",
    later: 'Pas maintenant',
    close: 'Fermer',
    guideTitle: 'Sur iPhone et iPad',
    guideText: "Ouvrez cette page dans Safari pour l'ajouter à votre écran d'accueil.",
    step1: "Touchez le bouton Partager, en bas de l'écran.",
    step2: "Choisissez Sur l'écran d'accueil.",
    step3: 'Vérifiez le nom, puis touchez Ajouter.',
    note: "Après l'ajout, ouvrez l'application et connectez-vous.",
    done: 'Compris',
    cancel: 'Annuler',
  },
  en: {
    label: 'Add MediSecours+ to your phone',
    title: 'MediSecours+ on your phone',
    text: 'SOS, first aid and your medical record open full screen.',
    cta: 'Add to Home Screen',
    later: 'Not now',
    close: 'Close',
    guideTitle: 'On iPhone and iPad',
    guideText: 'Open this page in Safari to add it to your Home Screen.',
    step1: 'Tap Share at the bottom of the screen.',
    step2: 'Choose Add to Home Screen.',
    step3: 'Check the name, then tap Add.',
    note: 'After adding it, open the app and sign in.',
    done: 'Got it',
    cancel: 'Cancel',
  },
}

function readPrefs(): Prefs {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Prefs>
      return {
        dismissedAt: typeof parsed.dismissedAt === 'number' ? parsed.dismissedAt : null,
        dismissCount: typeof parsed.dismissCount === 'number' ? parsed.dismissCount : 0,
        hiddenForever: parsed.hiddenForever === true,
      }
    }
  } catch { /* stockage indisponible */ }
  return { dismissedAt: null, dismissCount: 0, hiddenForever: false }
}

function writePrefs(prefs: Prefs) {
  try { window.localStorage.setItem(KEY, JSON.stringify(prefs)) } catch { /* ignore */ }
}

function isIOS(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent)
    || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
}

function isStandalone(): boolean {
  if (window.matchMedia('(display-mode: standalone)').matches) return true
  if ((window.navigator as Navigator & { standalone?: boolean }).standalone === true) return true
  // Safari sur iOS signale parfois standalone en display-mode: fullscreen.
  return isIOS() && window.matchMedia('(display-mode: fullscreen)').matches
}

export default function InstallBanner() {
  const language = typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'fr'
  const text = COPY[language]
  const [visible, setVisible] = useState(false)
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [showGuide, setShowGuide] = useState(false)

  const persistDismiss = useCallback(() => {
    const prefs = readPrefs()
    const count = prefs.dismissCount + 1
    writePrefs({ dismissedAt: Date.now(), dismissCount: count, hiddenForever: count >= MAX_DISMISS })
    setVisible(false)
    setShowGuide(false)
  }, [])

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setDeferred(event as BeforeInstallPromptEvent)
      setVisible(true)
    }
    const onInstalled = () => {
      writePrefs({ dismissedAt: null, dismissCount: 0, hiddenForever: true })
      setVisible(false)
      setShowGuide(false)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)

    const timer = window.setTimeout(() => {
      if (isStandalone()) {
        writePrefs({ dismissedAt: null, dismissCount: 0, hiddenForever: true })
        return
      }
      const prefs = readPrefs()
      if (prefs.hiddenForever || prefs.dismissCount >= MAX_DISMISS) return
      if (prefs.dismissedAt !== null && Date.now() - prefs.dismissedAt < SNOOZE_MS) return
      setVisible(true)
    }, 80)

    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const addToHomeScreen = async () => {
    if (!deferred || isIOS()) {
      setShowGuide(true)
      return
    }
    await deferred.prompt()
    const choice = await deferred.userChoice
    setDeferred(null)
    if (choice.outcome === 'accepted') {
      writePrefs({ dismissedAt: null, dismissCount: 0, hiddenForever: true })
      setVisible(false)
    } else {
      persistDismiss()
    }
  }

  if (!visible) return null

  return (
    <>
      <aside className={styles.banner} role="region" aria-label={text.label}>
        <div className={styles.inner}>
          <span className={styles.mark} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" stroke="currentColor" strokeWidth="1.7" />
              <path d="M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27" stroke="#10B981" strokeWidth="1.9" />
            </svg>
          </span>
          <div className={styles.copy}>
            <p className={styles.title}>{text.title}</p>
            <p className={styles.subtitle}>{text.text}</p>
          </div>
          <div className={styles.actions}>
            <button type="button" onClick={() => void addToHomeScreen()} className={styles.primary}>
              {text.cta}
            </button>
            <button type="button" onClick={persistDismiss} className={styles.secondary}>
              {text.later}
            </button>
          </div>
          <button type="button" onClick={persistDismiss} className={styles.close} aria-label={text.close}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </aside>

      {showGuide && (
        <div className={styles.backdrop} onClick={() => setShowGuide(false)}>
          <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={text.guideTitle} onClick={(event) => event.stopPropagation()}>
            <div className={styles.sheetHead}>
              <div>
                <p className={styles.sheetTitle}>{text.guideTitle}</p>
                <p className={styles.sheetText}>{text.guideText}</p>
              </div>
              <button type="button" onClick={() => setShowGuide(false)} className={styles.sheetClose} aria-label={text.close}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <ol className={styles.steps}>
              <li><span className={styles.number}>1</span><span>{text.step1}</span><Share size={17} aria-hidden="true" /></li>
              <li><span className={styles.number}>2</span><span>{text.step2}</span><Plus size={17} aria-hidden="true" /></li>
              <li><span className={styles.number}>3</span><span>{text.step3}</span><Check size={17} aria-hidden="true" /></li>
            </ol>
            <p className={styles.note}>{text.note}</p>
            <div className={styles.sheetActions}>
              <button type="button" onClick={() => setShowGuide(false)} className={styles.secondary}>
                {text.cancel}
              </button>
              <button type="button" onClick={persistDismiss} className={styles.done}>
                {text.done}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
