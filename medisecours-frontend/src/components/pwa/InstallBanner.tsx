'use client'

/* Bannière d'installation PWA — design « Protocole mural » : encre navy,
   accent mint, angles droits, ombre décalée. Report 7 jours, 2 fois maximum. */

import { useCallback, useEffect, useState } from 'react'
import { Download, Share, Smartphone, X, Check, ArrowRight } from 'lucide-react'
import styles from './InstallBanner.module.css'

// La bannière est rendue au-dessus de l'arbre React principal (avant le
// provider i18n) : elle porte donc sa propre copie courte, sans dépendance.
const t = (_key: string, fallback: string) => fallback

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type Prefs = { dismissedAt: number | null; dismissCount: number; hiddenForever: boolean }
const KEY = 'medisecours.install-banner.prefs.v1'
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_DISMISS = 2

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

function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
    || (window.navigator as Navigator & { standalone?: boolean }).standalone === true
}

export default function InstallBanner() {
  const [visible, setVisible] = useState(false)
  const [canPrompt, setCanPrompt] = useState(false)
  const [showIOSHelp, setShowIOSHelp] = useState(false)
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)

  const persistDismiss = useCallback(() => {
    const prefs = readPrefs()
    const next: Prefs = {
      dismissedAt: Date.now(),
      dismissCount: prefs.dismissCount + 1,
      hiddenForever: prefs.dismissCount + 1 >= MAX_DISMISS,
    }
    writePrefs(next)
    setVisible(false)
    setShowIOSHelp(false)
  }, [])

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setDeferred(event as BeforeInstallPromptEvent)
      setCanPrompt(true)
      setVisible(true)
    }
    const onInstalled = () => {
      writePrefs({ dismissedAt: null, dismissCount: 0, hiddenForever: true })
      setVisible(false)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)

    // Décision légèrement différée : laisse le temps au navigateur d'émettre
    // beforeinstallprompt, sans dépendre de requestAnimationFrame (qui ne
    // se déclenche pas dans un onglet en arrière-plan).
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

  const install = async () => {
    const ios = /iphone|ipad|ipod/i.test(window.navigator.userAgent)
    if (ios || !canPrompt || !deferred) {
      setShowIOSHelp(true)
      return
    }
    await deferred.prompt()
    const choice = await deferred.userChoice
    setDeferred(null)
    setCanPrompt(false)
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
      <aside className={styles.banner} role="region" aria-label={t('pwa.install.bannerLabel', "Installer l'application MediSecours+")}>
        <div className={styles.inner}>
          <span className={styles.mark} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 21s-8-5.5-8-12a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6.5-8 12-8 12Z" fill="none" stroke="currentColor" strokeWidth="1.7"/><rect x="10.4" y="6.5" width="3.2" height="8.4" rx="1" fill="currentColor"/><rect x="7.8" y="9.1" width="8.4" height="3.2" rx="1" fill="currentColor"/></svg>
          </span>
          <div className={styles.copy}>
            <p className={styles.title}>{t('pwa.install.title', 'Emportez MediSecours+ partout avec vous')}</p>
            <p className={styles.subtitle}>{t('pwa.install.subtitle', 'SOS, premiers soins, dossier médical et rappels : tout s’ouvre comme une application, sans magasin et en quelques secondes.')}</p>
          </div>
          <div className={styles.actions}>
            <button type="button" onClick={() => void install()} className={styles.install}>
              <Download size={16} aria-hidden="true" />
              {t('pwa.install.cta', 'Installer')}
            </button>
            <button type="button" onClick={persistDismiss} className={styles.later}>
              {t('pwa.install.later', 'Plus tard')}
            </button>
          </div>
          <button type="button" onClick={persistDismiss} className={styles.close} aria-label={t('common.close', 'Fermer')}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </aside>

      {showIOSHelp && (
        <div className={styles.sheetBackdrop} onClick={() => setShowIOSHelp(false)}>
          <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={t('pwa.install.helpTitle', 'Installer sur iPhone')} onClick={(e) => e.stopPropagation()}>
            <div className={styles.sheetHead}>
              <span className={styles.sheetIcon}><Smartphone size={22} aria-hidden="true" /></span>
              <div>
                <p className={styles.sheetTitle}>{t('pwa.install.helpTitle', 'Installer sur iPhone / iPad')}</p>
                <p className={styles.sheetSub}>{t('pwa.install.helpSub', 'Trois gestes et MediSecours+ rejoint votre écran d’accueil.')}</p>
              </div>
              <button type="button" onClick={() => setShowIOSHelp(false)} className={styles.close} aria-label={t('common.close', 'Fermer')}><X size={18} /></button>
            </div>
            <ol className={styles.steps}>
              <li><span>1</span>{t('pwa.install.step1', 'Touchez le bouton Partager de Safari')}<Share size={16} aria-hidden="true" /></li>
              <li><span>2</span>{t('pwa.install.step2', 'Choisissez « Sur l’écran d’accueil »')}<ArrowRight size={16} aria-hidden="true" /></li>
              <li><span>3</span>{t('pwa.install.step3', 'Validez « Ajouter »')}<Check size={16} aria-hidden="true" /></li>
            </ol>
            <button type="button" onClick={persistDismiss} className={styles.sheetDone}>{t('pwa.install.gotIt', 'Compris')}</button>
          </div>
        </div>
      )}
    </>
  )
}
