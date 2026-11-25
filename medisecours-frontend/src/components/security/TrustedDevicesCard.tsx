'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, LoaderCircle, MapPin, MonitorSmartphone, ShieldCheck, Trash2 } from 'lucide-react'

import Modal from '../ui/Modal'
import { useToast } from '../ui/Toast'
import { apiErrorMessage } from '@/lib/apiError'
import {
  getTrustedDevices,
  revokeAllTrustedDevices,
  revokeTrustedDevice,
  trustCurrentDevice,
  type TrustedDevice,
} from '@/lib/trustedDevices'

export default function TrustedDevicesCard() {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const locale = i18n.language?.startsWith('en') ? 'en-GB' : 'fr-FR'
  const [devices, setDevices] = useState<TrustedDevice[]>([])
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [password, setPassword] = useState('')

  const refresh = useCallback(async () => {
    try {
      setDevices(await getTrustedDevices())
    } catch {
      // La liste reste vide si le service n'est pas joignable.
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
  }, [refresh])

  const formatDate = (value: string | null | undefined) => {
    if (!value) return '—'
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '—'
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
  }

  const trust = async () => {
    setBusy(true)
    try {
      await trustCurrentDevice(password)
      toast.success(t('security.trustedDevices.trusted'))
      setConfirmOpen(false)
      setPassword('')
      await refresh()
    } catch (error) {
      toast.error(apiErrorMessage(error, t('security.trustedDevices.failed')))
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: number) => {
    setBusy(true)
    try {
      await revokeTrustedDevice(id)
      toast.success(t('security.trustedDevices.revoked'))
      await refresh()
    } catch (error) {
      toast.error(apiErrorMessage(error, t('security.trustedDevices.failed')))
    } finally {
      setBusy(false)
    }
  }

  const revokeAll = async () => {
    setBusy(true)
    try {
      await revokeAllTrustedDevices()
      toast.success(t('security.trustedDevices.revokedAll'))
      await refresh()
    } catch (error) {
      toast.error(apiErrorMessage(error, t('security.trustedDevices.failed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-[4px] border border-slate-200 bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-[#0B1A33]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[4px] bg-primary-50 text-primary-600 dark:bg-white/10 dark:text-mint-300">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{t('security.trustedDevices.title')}</h3>
            <p className="mt-1 text-[13px] leading-6 text-slate-500 dark:text-slate-400">{t('security.trustedDevices.subtitle')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => { setPassword(''); setConfirmOpen(true) }}
          className="inline-flex min-h-10 items-center gap-2 rounded-[3px] bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#173A67]"
        >
          <Check className="h-4 w-4" aria-hidden="true" />{t('security.trustedDevices.trustCurrent')}
        </button>
      </div>

      {devices.length === 0 ? (
        <p className="mt-4 rounded-[4px] border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
          {t('security.trustedDevices.empty')}
        </p>
      ) : (
        <div className="mt-4 divide-y divide-slate-100 dark:divide-white/5">
          {devices.map((device) => (
            <div key={device.id} className="flex flex-wrap items-center gap-3 py-3">
              <MonitorSmartphone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-800 dark:text-white">{device.label}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{device.active ? t('security.trustedDevices.active') : t('security.trustedDevices.inactive')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t('security.trustedDevices.lastSeen', { date: formatDate(device.lastSeenAt) })}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t('security.trustedDevices.expires', { date: formatDate(device.expiresAt) })}</span>
                  {device.city || device.country ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" aria-hidden="true" />{[device.city, device.country].filter(Boolean).join(', ')}</span>
                    </>
                  ) : null}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void revoke(device.id)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-[3px] border border-urgence-500/30 px-3 text-[11px] font-semibold text-urgence-600 transition hover:bg-urgence-500/10 disabled:opacity-60 dark:text-urgence-400"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />{t('security.trustedDevices.revoke')}
              </button>
            </div>
          ))}
          {devices.length > 1 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void revokeAll()}
              className="mt-2 text-xs font-semibold text-slate-500 underline underline-offset-2 disabled:opacity-60 dark:text-slate-400"
            >
              {t('security.trustedDevices.revokeAll')}
            </button>
          ) : null}
        </div>
      )}

      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('security.trustedDevices.confirmTitle')}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmOpen(false)} className="min-h-10 rounded-[3px] px-3 text-xs font-semibold text-slate-500 hover:bg-slate-50 dark:text-white/70 dark:hover:bg-white/5">
              {t('security.danger.cancel')}
            </button>
            <button
              type="button"
              disabled={busy || password === ''}
              onClick={() => void trust()}
              className="inline-flex min-h-10 items-center gap-2 rounded-[3px] bg-[#0F2C52] px-4 text-xs font-semibold text-white transition hover:bg-[#173A67] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {t('security.trustedDevices.confirm')}
            </button>
          </div>
        }
      >
        <p className="text-xs leading-6 text-slate-500 dark:text-slate-400">{t('security.trustedDevices.confirmIntro')}</p>
        <label className="mt-4 block text-xs font-semibold text-slate-700 dark:text-slate-200">
          {t('security.danger.passwordLabel')}
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-[4px] border border-slate-200 bg-white px-3 text-sm outline-none focus:border-mint-600 dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
        </label>
      </Modal>
    </section>
  )
}
