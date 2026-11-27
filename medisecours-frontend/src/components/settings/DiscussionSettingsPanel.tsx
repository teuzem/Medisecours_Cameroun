'use client'

/**
 * Réglages « Paramètres > Discussions ». Les valeurs sont enregistrées côté
 * serveur et appliquées par la messagerie sur tous les appareils du compte.
 */

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import api from '@/api/axios'
import { apiErrorMessage } from '@/lib/apiError'
import { useToast } from '../ui/Toast'
import GlassCard from '../ui/GlassCard'
import LoadingSpinner from '../ui/LoadingSpinner'
import Toggle from '../ui/Toggle'

type ChatTheme = 'default' | 'dark' | 'light'
type DiscussionSettings = {
  keepArchived: boolean
  messageNotifications: boolean
  messagePreviews: boolean
  chatTheme: ChatTheme
  updatedAt?: string
}

const defaults: DiscussionSettings = {
  keepArchived: true,
  messageNotifications: true,
  messagePreviews: true,
  chatTheme: 'default',
}

export default function DiscussionSettingsPanel() {
  const { t } = useTranslation()
  const toast = useToast()
  const [settings, setSettings] = useState<DiscussionSettings>(defaults)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    api.get<DiscussionSettings>('/api/me/messaging-settings')
      .then(({ data }) => { if (active) setSettings({ ...defaults, ...data }) })
      .catch(() => { /* valeurs par défaut si hors ligne */ })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const change = useCallback(async <K extends keyof DiscussionSettings>(key: K, value: DiscussionSettings[K]) => {
    const previous = settings
    const next = { ...settings, [key]: value }
    setSettings(next)
    setSaving(true)
    try {
      const { data } = await api.patch<DiscussionSettings>('/api/me/messaging-settings', { [key]: value })
      setSettings({ ...defaults, ...data })
      toast.success(t('messaging.settings.saved'))
    } catch (error) {
      setSettings(previous)
      toast.error(apiErrorMessage(error, t('messaging.settings.saveError')))
    } finally {
      setSaving(false)
    }
  }, [settings, t, toast])

  if (loading) return <LoadingSpinner label={t('messaging.settings.loading')} />

  return (
    <div className="space-y-4">
      <GlassCard className="p-5">
        <p className="text-[13px] font-semibold text-slate-500">{t('messaging.settings.archiveTitle')}</p>
        <div className="mt-3 space-y-3">
          <Toggle
            checked={settings.keepArchived}
            onChange={(value) => void change('keepArchived', value)}
            label={t('messaging.settings.keepArchivedLabel')}
            description={t('messaging.settings.keepArchivedDesc')}
          />
        </div>
      </GlassCard>

      <GlassCard className="p-5">
        <p className="text-[13px] font-semibold text-slate-500">{t('messaging.settings.notificationsTitle')}</p>
        <div className="mt-3 space-y-3">
          <Toggle
            checked={settings.messageNotifications}
            onChange={(value) => void change('messageNotifications', value)}
            label={t('messaging.settings.messageNotificationsLabel')}
            description={t('messaging.settings.messageNotificationsDesc')}
          />
          <Toggle
            checked={settings.messagePreviews}
            onChange={(value) => void change('messagePreviews', value)}
            label={t('messaging.settings.messagePreviewsLabel')}
            description={t('messaging.settings.messagePreviewsDesc')}
          />
        </div>
      </GlassCard>

      <GlassCard className="p-5">
        <p className="text-[13px] font-semibold text-slate-500">{t('messaging.settings.appearanceTitle')}</p>
        <label className="mt-3 block">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('messaging.settings.themeLabel')}</span>
          <select
            value={settings.chatTheme}
            onChange={(event) => void change('chatTheme', event.target.value as ChatTheme)}
            disabled={saving}
            className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="default">{t('messaging.settings.themeDefault')}</option>
            <option value="dark">{t('messaging.settings.themeDark')}</option>
            <option value="light">{t('messaging.settings.themeLight')}</option>
          </select>
          <span className="mt-1 block text-xs text-slate-400">{t('messaging.settings.themeDesc')}</span>
        </label>
      </GlassCard>
    </div>
  )
}
