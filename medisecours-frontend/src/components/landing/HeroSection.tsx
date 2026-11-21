'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import { useAuth } from '@/hooks/useAuth'
import WaveArt from './WaveArt'
import GoogleSmartButton from './GoogleSmartButton'

type Compteurs = { centres: number | null; medecins: number | null; personnels: number | null }

/**
 * Ligne de signalement (tickerGDP-like) : « Au service de votre santé. »
 * suivi des compteurs RÉELS de la plateforme (établissements partenaires,
 * médecins vérifiés, personnels validés), rafraîchis chaque minute.
 */
function HealthLine() {
  const { t } = useTranslation()
  const [compteurs, setCompteurs] = useState<Compteurs>({ centres: null, medecins: null, personnels: null })

  useEffect(() => {
    let annule = false
    const charger = async () => {
      const [partenaires, medecins, personnels] = await Promise.allSettled([
        api.get('/api/public/partenaires', { timeout: 20_000 }),
        api.get('/api/medecins-publics', { params: { limit: 1 }, timeout: 20_000 }),
        api.get('/api/personnels-publics', { params: { limit: 1 }, timeout: 20_000 }),
      ])
      if (annule) return
      setCompteurs({
        centres: partenaires.status === 'fulfilled' ? (partenaires.value.data as any)?.total ?? null : null,
        medecins: medecins.status === 'fulfilled' ? (medecins.value.data as any)?.['hydra:totalItems'] ?? null : null,
        personnels: personnels.status === 'fulfilled' ? (personnels.value.data as any)?.total ?? null : null,
      })
    }
    void charger()
    const interval = setInterval(() => void charger(), 60_000)
    return () => {
      annule = true
      clearInterval(interval)
    }
  }, [])

  const fmt = (n: number | null, sk: string, pk: string) => (n === null ? '—' : `${n}\u00A0${n > 1 ? pk : sk}`)

  return (
    <p className="hidden max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm font-medium text-[#35506B] dark:text-white/75 sm:flex xl:justify-start">
      <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-70" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-600" />
      </span>
      <span>{t('visitor.landing.v3.hero.tickerText')}</span>
      <span className="hidden text-[#9DB1C8] dark:text-white/35 sm:inline" aria-hidden="true">·</span>
      <span className="tabular-nums font-extrabold text-[#102237] dark:text-white">{fmt(compteurs.centres, t('visitor.landing.v3.hero.countCentre'), t('visitor.landing.v3.hero.countCentres'))}</span>
      <span className="text-[#9DB1C8] dark:text-white/35" aria-hidden="true">·</span>
      <span className="tabular-nums font-extrabold text-[#102237] dark:text-white">{fmt(compteurs.medecins, t('visitor.landing.v3.hero.countMedecin'), t('visitor.landing.v3.hero.countMedecins'))}</span>
      <span className="text-[#9DB1C8] dark:text-white/35" aria-hidden="true">·</span>
      <span className="tabular-nums font-extrabold text-[#102237] dark:text-white">{fmt(compteurs.personnels, t('visitor.landing.v3.hero.countPersonnel'), t('visitor.landing.v3.hero.countPersonnels'))}</span>
    </p>
  )
}

export default function HeroSection() {
  const { t } = useTranslation()
  const { isAuthenticated } = useAuth()

  return (
    <section
      className="relative flex flex-col overflow-hidden bg-white text-[#102237] dark:bg-[#08131f] dark:text-white xl:block"
      aria-label={t('visitor.landing.v3.hero.ariaLabel')}
    >
      {/* Desktop xl : 70 % texte / 30 % wave — tablette et mobile : pas de wave, */}
      {/* texte pleine largeur, section unique plein écran. */}
      <div className="grid w-full grid-cols-1 xl:grid-cols-[7fr_3fr]">
        <div className="relative px-5 pb-0 pt-0 sm:px-8 lg:px-14 xl:pb-16 xl:pl-20 xl:pt-20">
          <HealthLine />

          <h1 className="ms-display mt-6 text-center text-[1.75rem] font-extrabold leading-[1.02] tracking-[-0.038em] text-[#102237] dark:text-white sm:text-4xl md:text-5xl lg:text-[3.5rem] lg:leading-[0.97] xl:text-left xl:text-[clamp(3.5rem,4.4vw,4.3rem)] xl:leading-[0.95]">
            {t('visitor.landing.v3.hero.titleTop')}
            <br />
            <span className="text-[#E33745]">{t('visitor.landing.v3.hero.titleMiddle')}</span>{' '}
            <span className="text-[#3085A2]">{t('visitor.landing.v3.hero.titleAccent')}</span>
          </h1>

          <p className="mt-6 max-w-[1000px] hyphens-auto text-justify text-[1rem] leading-[1.72] text-[#35506B] dark:text-white/80 sm:text-[1rem] sm:leading-[1.72] xl:text-[1.12rem] xl:leading-8 xl:hyphens-none">
            <strong className="font-semibold text-[#102237] dark:text-white">{t('visitor.landing.v3.hero.subA')}</strong>
            <span className="font-semibold text-[#3085A2] dark:text-mint-300">{t('visitor.landing.v3.hero.subB1')}</span>
            {t('visitor.landing.v3.hero.subB2')}
            <strong className="font-semibold text-[#102237] dark:text-white">{t('visitor.landing.v3.hero.subC')}</strong>
            <strong className="font-bold text-[#E33745] dark:text-rose-300">{t('visitor.landing.v3.hero.subD')}</strong>
            {t('visitor.landing.v3.hero.subE')}
            <strong className="font-semibold text-[#102237] dark:text-white">{t('visitor.landing.v3.hero.subF')}</strong>
            {t('visitor.landing.v3.hero.subG')}
            <span className="font-semibold text-[#3085A2] dark:text-mint-300">{t('visitor.landing.v3.hero.subH')}</span>
            {t('visitor.landing.v3.hero.subI')}
          </p>

          {/* Connexion / Google : uniquement pour les visiteurs non connectés.
              Dès que la session est active, les deux boutons disparaissent. */}
          {!isAuthenticated ? (
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:items-center sm:justify-center xl:justify-start xl:items-center">
              <Link
                href="/login"
                className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-[#1A3958] px-6 text-[15px] font-bold text-white shadow-[0_10px_28px_-12px_rgba(26,57,88,0.55)] transition hover:bg-[#102237] focus:outline-none focus:ring-4 focus:ring-[#1A3958]/20 dark:bg-white dark:text-[#102237] dark:hover:bg-emerald-100"
              >
                {t('visitor.landing.v3.hero.ctaPrimary')}
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
              <GoogleSmartButton label={t('visitor.landing.v3.hero.ctaGoogle')} />
            </div>
          ) : null}
        </div>

        {/* Wave décorative — desktop xl uniquement, du sommet à la base du hero.
            Sur tablette et mobile : masquée, le texte occupe toute la largeur. */}
        <div className="relative hidden h-auto min-h-[420px] xl:block" aria-hidden="true">
          <WaveArt className="absolute inset-0 h-full w-full" />
        </div>
      </div>
    </section>
  )
}
