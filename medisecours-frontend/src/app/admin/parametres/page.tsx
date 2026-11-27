'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'
import { Activity, ChevronRight, Info, Key, MessageCircle, Save, UserRound } from 'lucide-react'
import api from '../../../api/axios'
import { useAuth } from '../../../hooks/useAuth'
import LoadingSpinner from '../../../components/ui/LoadingSpinner'
import Button from '../../../components/ui/Button'
import Modal from '../../../components/ui/Modal'
import { useToast } from '../../../components/ui/Toast'

export default function AdminParametresPage() {
  const { user, updateUser, logout } = useAuth()
  const router = useRouter()
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const [savingProfile, setSavingProfile] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [passwordForm, setPasswordForm] = useState({ current: '', new: '', confirm: '' })
  const [mfaCode, setMfaCode] = useState('')
  const [mfaRequired, setMfaRequired] = useState(false)
  const [auditLog, setAuditLog] = useState([])
  const [loadingAudit, setLoadingAudit] = useState(false)
  const [form, setForm] = useState({
    prenom: user?.prenom || '',
    nom: user?.nom || '',
    email: user?.email || '',
    telephone: user?.telephone || '',
  })

  const loadAuditLog = async () => {
    setLoadingAudit(true)
    try {
      const { data } = await api.get('/api/admin/audit-log')
      setAuditLog(data.entries || [])
    } catch {
      toast.error(t('admin.parametres.toastAuditError'))
    } finally {
      setLoadingAudit(false)
    }
  }

  const setFormField = (key: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((current) => ({ ...current, [key]: e.target.value }))
  const setPasswordField = (key: string) => (e: React.ChangeEvent<HTMLInputElement>) => setPasswordForm((current) => ({ ...current, [key]: e.target.value }))

  const handleSaveProfile = async () => {
    setSavingProfile(true)
    try {
      const profilePayload = { ...form }
      delete (profilePayload as Partial<typeof form>).email
      const { data } = await api.patch(`/api/users/${user.id}`, profilePayload, {
        headers: { 'Content-Type': 'application/merge-patch+json' },
      })
      updateUser({ ...user, ...data })
      toast.success(t('admin.parametres.toastProfileUpdated'))
    } catch {
      toast.error(t('admin.parametres.toastProfileError'))
    } finally {
      setSavingProfile(false)
    }
  }

  const handleChangePassword = async () => {
    if (passwordForm.new !== passwordForm.confirm) {
      toast.error(t('admin.parametres.toastPasswordMismatch'))
      return
    }

    setChangingPassword(true)
    try {
      await api.post('/api/auth/change-password', {
        currentPassword: passwordForm.current,
        newPassword: passwordForm.new,
        ...(mfaCode.trim() ? { mfaCode: mfaCode.trim() } : {}),
      })
      toast.success(t('admin.parametres.toastPasswordUpdated'))
      setShowPasswordModal(false)
      setPasswordForm({ current: '', new: '', confirm: '' })
      setMfaCode('')
      setMfaRequired(false)
      await logout()
      router.push('/login')
    } catch (error: any) {
      const code = error?.response?.data?.code
      if (code === 'mfa_required' || code === 'mfa_failed') {
        setMfaRequired(true)
        toast.error(t('security.proof.mfaRequired'))
      } else {
        toast.error(t('admin.parametres.toastPasswordError'))
      }
    } finally {
      setChangingPassword(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="bg-primary-500 p-6 text-white">
          <h1 className="font-display text-3xl font-semibold tracking-tight">{t('admin.parametres.title')}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/72">
            {t('admin.parametres.description')}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-1">
          <MetricCard label={t('admin.parametres.metricRole')} value={t('admin.parametres.roleAdmin')} tone="green" />
          <MetricCard label={t('admin.parametres.metricAudit')} value={auditLog.length || '0'} tone="blue" />
          <MetricCard label={t('admin.parametres.metricVersion')} value="1.0.0" tone="neutral" />
        </div>
      </section>

      <Link href="/admin/parametres/discussions" className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-mint-500 dark:border-slate-700 dark:bg-slate-900/40">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mint-100 text-mint-700"><MessageCircle className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200">{t('messaging.settings.title')}</span>
          <span className="block text-xs text-slate-400">{t('messaging.settings.subtitle')}</span>
        </span>
        <ChevronRight className="h-4 w-4 text-slate-400" />
      </Link>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <Panel
            icon={UserRound}
            title={t('admin.parametres.profileTitle')}
            description={t('admin.parametres.profileDesc')}
            iconTone="green"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label={t('admin.parametres.fieldPrenom')} value={form.prenom} onChange={setFormField('prenom')} />
              <Field label={t('admin.parametres.fieldNom')} value={form.nom} onChange={setFormField('nom')} />
              <Field label={t('admin.parametres.fieldEmail')} value={form.email} onChange={setFormField('email')} readOnly />
              <Field label={t('admin.parametres.fieldTelephone')} value={form.telephone} onChange={setFormField('telephone')} />
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <Button onClick={handleSaveProfile} variant="primary" isLoading={savingProfile}>
                <Save className="h-4 w-4" /> {t('admin.parametres.profileSave')}
              </Button>
              <Button onClick={() => setShowPasswordModal(true)} variant="secondary">
                <Key className="h-4 w-4" /> {t('admin.parametres.changePassword')}
              </Button>
            </div>
          </Panel>

          <Panel
            icon={Activity}
            title={t('admin.parametres.auditTitle')}
            description={t('admin.parametres.auditDesc')}
            iconTone="blue"
            action={(
              <Button onClick={loadAuditLog} variant="secondary" size="sm">
                {t('admin.parametres.auditRefresh')}
              </Button>
            )}
          >
            {loadingAudit ? (
              <LoadingSpinner label={t('admin.parametres.auditLoading')} />
            ) : auditLog.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
                {t('admin.parametres.auditEmpty')}
              </div>
            ) : (
              <div className="max-h-[420px] overflow-x-auto overflow-y-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="sticky top-0 bg-white">
                    <tr className="text-left text-xs text-slate-500">
                      <th className="px-5 py-4 font-semibold">{t('admin.parametres.thDate')}</th>
                      <th className="px-5 py-4 font-semibold">{t('admin.parametres.thAction')}</th>
                      <th className="px-5 py-4 font-semibold">{t('admin.parametres.thEntite')}</th>
                      <th className="px-5 py-4 font-semibold">{t('admin.parametres.thUtilisateur')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLog.map((entry: any) => (
                      <tr key={entry.id ?? `${entry.loggedAt}-${entry.action}`} className="border-t border-slate-200">
                        <td className="px-5 py-4 text-[#4c584c]">{new Date(entry.loggedAt).toLocaleString(i18n.language?.startsWith('en') ? 'en-US' : 'fr-FR')}</td>
                        <td className="px-5 py-4 font-medium text-[#172216]">{entry.action}</td>
                        <td className="px-5 py-4 text-[#4c584c]">
                          {entry.objectClass?.split('\\').pop()}
                          {entry.objectId != null ? <span className="text-slate-400"> #{entry.objectId}</span> : null}
                        </td>
                        <td className="px-5 py-4 text-[#4c584c]">{entry.username || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <Panel
          icon={Info}
          title={t('admin.parametres.infoTitle')}
          description={t('admin.parametres.infoDesc')}
          iconTone="amber"
        >
          <dl className="space-y-3">
            <InfoRow label={t('admin.parametres.infoNom')} value="MediSecours+" />
            <InfoRow label={t('admin.parametres.infoMarche')} value="Cameroun" />
            <InfoRow label={t('admin.parametres.infoFrontend')} value="Next.js 16" />
            <InfoRow label={t('admin.parametres.infoBackend')} value="Symfony 7.4 + API Platform 4" />
            <InfoRow label={t('admin.parametres.infoBase')} value="PostgreSQL 15" />
            <InfoRow label={t('admin.parametres.infoVersion')} value="1.0.0" />
          </dl>
        </Panel>
      </section>

      {showPasswordModal && (
        <Modal isOpen onClose={() => setShowPasswordModal(false)} title={t('admin.parametres.passwordModalTitle')}>
          <div className="space-y-4">
            <Field
              label={t('admin.parametres.fieldCurrent')}
              type="password"
              value={passwordForm.current}
              onChange={setPasswordField('current')}
            />
            <Field
              label={t('admin.parametres.fieldNew')}
              type="password"
              value={passwordForm.new}
              onChange={setPasswordField('new')}
            />
            <Field
              label={t('admin.parametres.fieldConfirm')}
              type="password"
              value={passwordForm.confirm}
              onChange={setPasswordField('confirm')}
            />
            {mfaRequired && (
              <Field
                label={t('security.proof.codeTotp')}
                type="text"
                value={mfaCode}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMfaCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14))}
              />
            )}
          </div>
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowPasswordModal(false)} disabled={changingPassword}>
              {t('admin.parametres.cancel')}
            </Button>
            <Button variant="primary" onClick={handleChangePassword} isLoading={changingPassword}>
              <Key className="h-4 w-4" /> {t('admin.parametres.changePasswordBtn')}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Panel({ icon: Icon, title, description, children, iconTone = 'green', action = null }: { icon: any; title: string; description: string; children: React.ReactNode; iconTone?: string; action?: React.ReactNode }) {
  const toneMap = {
    green: 'bg-[#eef6ea] text-[#2f6b45]',
    blue: 'bg-[#eef3fa] text-[#285074]',
    amber: 'bg-[#fff7e8] text-[#9b6b17]',
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${toneMap[iconTone as keyof typeof toneMap] || toneMap.green}`}>
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-lg font-semibold text-[#152116]">{title}</p>
            <p className="mt-1 text-sm text-[#6f796c]">{description}</p>
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function Field({ label, value, onChange, type = 'text', readOnly = false }: { label: string; value: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; type?: string; readOnly?: boolean }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold text-slate-500">{label}</label>
      <input
        type={type}
        value={value || ''}
        onChange={onChange}
        readOnly={readOnly}
        className={`w-full rounded-2xl border border-[#dfe5db] bg-slate-50 px-4 py-3 text-sm text-[#223023] outline-none transition focus:border-[#bfd0bd] focus:bg-white ${readOnly ? 'cursor-not-allowed opacity-65' : ''}`}
      />
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-[#e8ece4] bg-[#fbfcfa] px-4 py-3">
      <dt className="text-sm text-[#71806f]">{label}</dt>
      <dd className="text-sm font-semibold text-[#172216]">{value}</dd>
    </div>
  )
}

function MetricCard({ label, value, tone = 'neutral' }: { label: string; value: any; tone?: string }) {
  const tones: Record<string, string> = {
    neutral: 'bg-white text-[#152116]',
    green: 'bg-[#f3f9f1] text-[#2f6b45]',
    blue: 'bg-[#f3f6fb] text-[#285074]',
  }

  return (
    <div className={`rounded-lg border border-slate-200 p-5 ${tones[tone] || tones.neutral}`}>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-3 font-display text-3xl font-semibold tracking-tight">{value}</p>
    </div>
  )
}
