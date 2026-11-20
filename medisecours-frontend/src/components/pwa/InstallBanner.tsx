'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Check,
  Download,
  Monitor,
  MoreVertical,
  Plus,
  Share,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import styles from './InstallBanner.module.css'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type Prefs = { dismissedAt: number | null; dismissCount: number; hiddenForever: boolean }
type Device = 'ios' | 'android' | 'desktop'

const KEY = 'medisecours.install-banner.prefs.v2'
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_DISMISS = 2
const BANNER_CLASS = 'pwa-banner-visible'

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
  } catch {
    return { dismissedAt: null, dismissCount: 0, hiddenForever: false }
  }
  return { dismissedAt: null, dismissCount: 0, hiddenForever: false }
}

function writePrefs(prefs: Prefs) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // stockage indisponible
  }
}

function detectDevice(): Device {
  const ua = window.navigator.userAgent
  if (/iphone|ipad|ipod/i.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)) {
    return 'ios'
  }
  if (/android/i.test(ua)) return 'android'
  return 'desktop'
}

function isStandalone(): boolean {
  if (window.matchMedia('(display-mode: standalone)').matches) return true
  if ((window.navigator as Navigator & { standalone?: boolean }).standalone === true) return true
  return detectDevice() === 'ios' && window.matchMedia('(display-mode: fullscreen)').matches
}

export default function InstallBanner() {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [showGuide, setShowGuide] = useState(false)
  const [device, setDevice] = useState<Device>('desktop')
  const [compact, setCompact] = useState(false)

  const tr = (key: string) => t(`pwa.install.${key}`)

  useEffect(() => {
    setDevice(detectDevice())
    const query = window.matchMedia('(max-width: 980px)')
    const onResize = () => setCompact(query.matches)
    onResize()
    query.addEventListener('change', onResize)
    return () => query.removeEventListener('change', onResize)
  }, [])

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      const prefs = readPrefs()
      if (prefs.hiddenForever || isStandalone()) return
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
    }, 120)

    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle(BANNER_CLASS, visible)
    return () => document.documentElement.classList.remove(BANNER_CLASS)
  }, [visible])

  const persistDismiss = useCallback(() => {
    const prefs = readPrefs()
    const count = prefs.dismissCount + 1
    writePrefs({ dismissedAt: Date.now(), dismissCount: count, hiddenForever: count >= MAX_DISMISS })
    setVisible(false)
    setShowGuide(false)
  }, [])

  const addToHomeScreen = async () => {
    if (!deferred || device === 'ios') {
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

  const title = device === 'ios' ? tr('titleIos') : device === 'android' ? tr('titleAndroid') : tr('titleDesktop')
  const text = device === 'ios' ? tr('textIos') : device === 'android' ? tr('textAndroid') : tr('textDesktop')
  const guideTitle = device === 'ios' ? tr('guideIosTitle') : device === 'android' ? tr('guideAndroidTitle') : tr('guideDesktopTitle')
  const guideText = device === 'ios' ? tr('guideIosText') : device === 'android' ? tr('guideAndroidText') : tr('guideDesktopText')
  const steps = device === 'ios'
    ? [tr('iosStep1'), tr('iosStep2'), tr('iosStep3')]
    : device === 'android'
      ? [tr('androidStep1'), tr('androidStep2'), tr('androidStep3')]
      : [tr('desktopStep1'), tr('desktopStep2'), tr('desktopStep3')]
  const icons = device === 'ios'
    ? [Share, Plus, Check]
    : device === 'android'
      ? [MoreVertical, Plus, Check]
      : [Download, Check, Monitor]

  return (
    <>
      <aside className={styles.banner} role="region" aria-label={tr('label')}>
        <div className={styles.inner}>
          <span className={styles.mark} aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/caduceus.svg" width={30} height={30} alt="" />
          </span>
          <div className={styles.copy}>
            <p className={styles.title}>{title}</p>
            {!compact && <p className={styles.subtitle}>{text}</p>}
          </div>
          <div className={styles.actions}>
            <button type="button" onClick={() => void addToHomeScreen()} className={styles.primary}>
              {compact ? tr('ctaShort') : tr('cta')}
            </button>
            {!compact && (
              <button type="button" onClick={persistDismiss} className={styles.secondary}>
                {tr('later')}
              </button>
            )}
          </div>
          <button type="button" onClick={persistDismiss} className={styles.close} aria-label={tr('close')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </aside>

      {showGuide && (
        <div className={styles.backdrop} onClick={() => setShowGuide(false)}>
          <div
            className={styles.sheet}
            role="dialog"
            aria-modal="true"
            aria-label={guideTitle}
            onClick={(event) => event.stopPropagation()}
          >
            <div className={styles.sheetHead}>
              <div>
                <p className={styles.sheetTitle}>{guideTitle}</p>
                <p className={styles.sheetText}>{guideText}</p>
              </div>
              <button type="button" onClick={() => setShowGuide(false)} className={styles.sheetClose} aria-label={tr('close')}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <ol className={styles.steps}>
              {steps.map((step, index) => {
                const Icon = icons[index]
                return (
                  <li key={step}>
                    <span className={styles.number}>{index + 1}</span>
                    <span>{step}</span>
                    <Icon size={17} aria-hidden="true" />
                  </li>
                )
              })}
            </ol>
            <p className={styles.note}>{tr('note')}</p>
            <div className={styles.sheetActions}>
              <button type="button" onClick={() => setShowGuide(false)} className={styles.secondary}>
                {tr('cancel')}
              </button>
              <button type="button" onClick={persistDismiss} className={styles.done}>
                {tr('done')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
