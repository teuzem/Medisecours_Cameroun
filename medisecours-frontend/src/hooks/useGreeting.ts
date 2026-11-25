'use client'

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from './useAuth'

/**
 * Salutation du tableau de bord : Bonjour / Bon après-midi / Bonsoir suivie
 * du nom complet de l'utilisateur connecté. Même règle pour tous les rôles.
 */
export function useGreeting() {
  const { t } = useTranslation()
  const { user } = useAuth()

  return useMemo(() => {
    const name = `${user?.prenom ?? ''} ${user?.nom ?? ''}`.replace(/\s+/g, ' ').trim()
      || user?.email?.split('@')[0]
      || ''
    const hour = new Date().getHours()
    const key = hour < 12 ? 'common.greetingMorning' : hour < 18 ? 'common.greetingAfternoon' : 'common.greetingEvening'
    return name ? t(key, { name }) : t('common.greetingMorning', { name: '' }).trim()
  }, [t, user?.prenom, user?.nom, user?.email])
}
