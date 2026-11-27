'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, LoaderCircle, Plus, Trash2, Upload } from 'lucide-react'

import SocialIcon, { type SocialNetwork } from '@/components/brand/SocialIcons'
import Badge from '@/components/ui/Badge'
import { useToast } from '@/components/ui/Toast'
import api from '@/api/axios'
import { apiErrorMessage } from '@/lib/apiError'
import { SOCIAL_NETWORKS, resolveTeamPhoto, type TeamMember, type TeamPayload } from '@/lib/team'

const EMPTY: TeamPayload = {
  fullName: '',
  role: '',
  bio: null,
  photo: null,
  photoPosition: 'center',
  socialLinks: {},
  displayOrder: 0,
  isFounder: false,
  active: true,
}

export default function TeamWorkspace() {
  const { t } = useTranslation()
  const toast = useToast()
  const [members, setMembers] = useState<TeamMember[]>([])
  const [form, setForm] = useState<TeamPayload>(EMPTY)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [network, setNetwork] = useState<SocialNetwork>('linkedin')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get('/api/admin/team-members')
      setMembers(Array.isArray(data?.items) ? data.items : [])
    } catch (error) {
      toast.error(apiErrorMessage(error, t('admin.team.failed')))
    }
  }, [t, toast])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
  }, [refresh])

  const startEdit = (member: TeamMember) => {
    setEditingId(member.id)
    setForm({
      fullName: member.fullName,
      role: member.role,
      bio: member.bio,
      photo: member.photo,
      photoPosition: member.photoPosition,
      socialLinks: { ...member.socialLinks },
      displayOrder: member.displayOrder,
      isFounder: member.isFounder,
      active: member.active,
    })
    setUrl('')
  }

  const reset = () => {
    setEditingId(null)
    setForm(EMPTY)
    setUrl('')
  }

  const save = async () => {
    setBusy(true)
    try {
      if (editingId !== null) {
        await api.patch(`/api/admin/team-members/${editingId}`, form)
      } else {
        await api.post('/api/admin/team-members', form)
      }
      toast.success(t('admin.team.saved'))
      reset()
      await refresh()
    } catch (error) {
      toast.error(apiErrorMessage(error, t('admin.team.failed')))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (member: TeamMember) => {
    if (!window.confirm(t('admin.team.deleteConfirm', { name: member.fullName }))) return
    setBusy(true)
    try {
      await api.delete(`/api/admin/team-members/${member.id}`)
      toast.success(t('admin.team.deleted'))
      if (editingId === member.id) reset()
      await refresh()
    } catch (error) {
      toast.error(apiErrorMessage(error, t('admin.team.failed')))
    } finally {
      setBusy(false)
    }
  }

  const uploadPhoto = async (file: File | undefined) => {
    if (!file || editingId === null) return
    const data = new FormData()
    data.append('file', file)
    setBusy(true)
    try {
      const { data: response } = await api.post(`/api/admin/team-members/${editingId}/photo`, data, { headers: { 'Content-Type': 'multipart/form-data' } })
      const updated = response?.item as TeamMember | undefined
      if (updated) {
        setForm((current) => ({ ...current, photo: updated.photo, photoPosition: updated.photoPosition }))
      }
      toast.success(t('admin.team.uploaded'))
      await refresh()
    } catch (error) {
      toast.error(apiErrorMessage(error, t('admin.team.uploadFailed')))
    } finally {
      setBusy(false)
    }
  }

  const addLink = () => {
    const trimmed = url.trim()
    if (!trimmed || !/^https:\/\/[^\s]+\.[^\s]+/i.test(trimmed)) {
      toast.error(t('admin.team.linkInvalid'))
      return
    }
    setForm((current) => ({ ...current, socialLinks: { ...current.socialLinks, [network]: trimmed } }))
    setUrl('')
  }

  const field = 'min-h-11 w-full border border-primary-500/20 bg-white px-3 text-sm text-primary-900 outline-none focus:border-mint-600 dark:border-white/15 dark:bg-white/5 dark:text-white'
  const label = 'mb-1.5 block text-xs font-bold text-primary-900 dark:text-white'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-primary-900 dark:text-white">{t('admin.team.title')}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-primary-700 dark:text-primary-100">{t('admin.team.subtitle')}</p>
        </div>
        <button type="button" onClick={reset} className="inline-flex min-h-11 items-center gap-2 bg-[#0F2C52] px-5 text-sm font-bold text-white transition hover:bg-[#173A67]">
          <Plus className="h-4 w-4" />{t('admin.team.new')}
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="space-y-3">
          {members.length === 0 ? (
            <p className="border border-dashed border-primary-500/20 px-5 py-10 text-center text-sm text-primary-600 dark:text-white/70">{t('admin.team.empty')}</p>
          ) : (
            members.map((member) => (
              <div key={member.id} className={`flex items-center gap-3 border p-4 ${editingId === member.id ? 'border-mint-500 bg-mint-50/50 dark:bg-mint-500/10' : 'border-primary-500/15 bg-white dark:border-white/10 dark:bg-white/5'}`}>
                <div className="h-14 w-14 shrink-0 overflow-hidden bg-primary-500/10">
                  {resolveTeamPhoto(member.photo) ? (
                    <img src={resolveTeamPhoto(member.photo) ?? ''} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="grid h-full w-full place-items-center font-bold text-primary-600 dark:text-white">{member.fullName.slice(0, 1)}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-primary-900 dark:text-white">{member.fullName}</p>
                  <p className="truncate text-xs text-primary-600 dark:text-primary-100">{member.role}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-semibold text-primary-500">
                    {member.isFounder ? <span>{t('admin.team.founder')}</span> : null}
                    {member.active ? <span>{t('admin.team.active')}</span> : null}
                  </p>
                </div>
                <button type="button" onClick={() => startEdit(member)} className="rounded border border-primary-500/20 px-3 py-2 text-xs font-semibold text-primary-800 transition hover:border-mint-500 dark:border-white/15 dark:text-white">
                  {t('admin.team.edit')}
                </button>
                <button type="button" disabled={busy} onClick={() => void remove(member)} aria-label={t('admin.team.delete')} className="grid h-9 w-9 place-items-center text-urgence-600 transition hover:bg-urgence-500/10 disabled:opacity-60">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="border border-primary-500/15 bg-white p-5 dark:border-white/10 dark:bg-white/5">
          <h3 className="font-display text-lg font-bold text-primary-900 dark:text-white">{editingId !== null ? t('admin.team.edit') : t('admin.team.new')}</h3>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className={label}>{t('admin.team.fullName')}</span>
              <input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} className={field} />
            </label>
            <label className="block">
              <span className={label}>{t('admin.team.role')}</span>
              <input value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} className={field} />
            </label>
            <label className="block">
              <span className={label}>{t('admin.team.bio')}</span>
              <textarea rows={3} value={form.bio ?? ''} onChange={(event) => setForm({ ...form, bio: event.target.value || null })} className={field} />
            </label>
            <div>
              <span className={label}>{t('admin.team.photo')}</span>
              {resolveTeamPhoto(form.photo) ? (
                <img src={resolveTeamPhoto(form.photo) ?? ''} alt="" className="mb-2 h-20 w-20 object-cover" />
              ) : null}
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 border border-primary-500/20 px-3 text-xs font-semibold text-primary-800 transition hover:border-mint-500 dark:border-white/15 dark:text-white">
                <Upload className="h-4 w-4" />{t('admin.team.photoUpload')}
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={editingId === null || busy} onChange={(event) => void uploadPhoto(event.target.files?.[0])} />
              </label>
              <p className="mt-1 text-[11px] leading-5 text-primary-500">{t('admin.team.photoHint')}</p>
            </div>
            <label className="block">
              <span className={label}>{t('admin.team.photoPosition')}</span>
              <select value={form.photoPosition} onChange={(event) => setForm({ ...form, photoPosition: event.target.value as TeamPayload['photoPosition'] })} className={field}>
                <option value="center">{t('admin.team.photoCenter')}</option>
                <option value="top">{t('admin.team.photoTop')}</option>
                <option value="bottom">{t('admin.team.photoBottom')}</option>
              </select>
            </label>

            <div className="border-t border-primary-500/10 pt-4">
              <span className={label}>{t('admin.team.socialTitle')}</span>
              <p className="mb-3 text-[11px] leading-5 text-primary-500">{t('admin.team.socialHint')}</p>
              <div className="flex gap-2">
                <select value={network} onChange={(event) => setNetwork(event.target.value as SocialNetwork)} className={field}>
                  {SOCIAL_NETWORKS.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
                <button type="button" onClick={addLink} className="shrink-0 bg-[#0F2C52] px-4 text-xs font-bold text-white">{t('admin.team.addLink')}</button>
              </div>
              <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://" className={`${field} mt-2`} />
              {Object.entries(form.socialLinks).length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {Object.entries(form.socialLinks).map(([itemNetwork, itemUrl]) => (
                    <li key={itemNetwork} className="flex items-center gap-2 border border-primary-500/15 p-2 dark:border-white/10">
                      <SocialIcon network={SOCIAL_NETWORKS.includes(itemNetwork as (typeof SOCIAL_NETWORKS)[number]) ? itemNetwork as (typeof SOCIAL_NETWORKS)[number] : 'website'} className="h-5 w-5" />
                      <span className="min-w-0 flex-1 truncate text-xs text-primary-700 dark:text-primary-100">{itemUrl}</span>
                      <button type="button" aria-label={t('admin.team.removeLink')} onClick={() => setForm((current) => {
                        const next = { ...current.socialLinks }
                        delete next[itemNetwork]
                        return { ...current, socialLinks: next }
                      })} className="text-urgence-600"><Trash2 className="h-3.5 w-3.5" /></button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={label}>{t('admin.team.order')}</span>
                <input type="number" min={0} max={999} value={form.displayOrder} onChange={(event) => setForm({ ...form, displayOrder: Number(event.target.value) })} className={field} />
              </label>
              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-primary-900 dark:text-white">
                  <input type="checkbox" checked={form.isFounder} onChange={(event) => setForm({ ...form, isFounder: event.target.checked })} className="h-4 w-4 accent-[#0F2C52]" />
                  {t('admin.team.founder')}
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-primary-900 dark:text-white">
                  <input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} className="h-4 w-4 accent-[#0F2C52]" />
                  {t('admin.team.active')}
                </label>
              </div>
            </div>

            <div className="border-t border-primary-500/10 pt-4">
              <span className={label}>{t('admin.team.preview')}</span>
              <div className="mt-3 overflow-hidden border border-primary-500/15 bg-white dark:border-white/10 dark:bg-white/5">
                <div className="aspect-[4/5] w-full overflow-hidden bg-ms-100">
                  {resolveTeamPhoto(form.photo) ? (
                    <img
                      src={resolveTeamPhoto(form.photo) ?? ''}
                      alt=""
                      className="h-full w-full object-cover"
                      style={{ objectPosition: form.photoPosition }}
                    />
                  ) : (
                    <div className="grid h-full w-full place-items-center font-display text-4xl font-bold text-primary-500/40">
                      {form.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('') || '—'}
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <p className="break-words font-display text-[16px] font-extrabold leading-snug text-primary-900 dark:text-white">{form.fullName || '—'}</p>
                  <p className="mt-1 text-[13px] text-primary-500">{form.role || '—'}</p>
                  {form.isFounder ? <div className="mt-2"><Badge tone="blue">{t('admin.team.founder')}</Badge></div> : null}
                  {form.bio ? <p className="mt-2 text-[12px] leading-5 text-primary-500">{form.bio}</p> : null}
                  {Object.entries(form.socialLinks).length > 0 ? (
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {Object.entries(form.socialLinks).map(([itemNetwork, itemUrl]) => (
                        <li key={itemNetwork} title={itemUrl} className="grid h-8 w-8 place-items-center border border-primary-100 p-1.5 text-primary-500 dark:border-white/15">
                          <SocialIcon network={SOCIAL_NETWORKS.includes(itemNetwork as (typeof SOCIAL_NETWORKS)[number]) ? itemNetwork as (typeof SOCIAL_NETWORKS)[number] : 'website'} className="h-full w-full" />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button type="button" disabled={busy || !form.fullName.trim() || !form.role.trim()} onClick={() => void save()} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 bg-[#0F2C52] px-5 text-sm font-bold text-white transition hover:bg-[#173A67] disabled:opacity-60">
                {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {busy ? t('admin.team.saving') : t('admin.team.save')}
              </button>
              <button type="button" onClick={reset} className="min-h-11 border border-primary-500/20 px-4 text-xs font-semibold text-primary-700 dark:border-white/15 dark:text-white">{t('admin.team.cancel')}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
