'use client'

import { useState } from 'react'
import { AlertCircle, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

/** Saisie de liste de valeurs (allergies, antécédents…) avec validation. */
export default function TagEditor({
  tags,
  onChange,
  placeholder,
  tone = 'neutral',
}: {
  tags: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  tone?: 'neutral' | 'danger'
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const value = draft.trim()
  const duplicate = value.length > 0 && tags.some((tag) => tag.toLowerCase() === value.toLowerCase())

  const add = () => {
    if (!value || duplicate) return
    onChange([...tags, value])
    setDraft('')
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault()
              add()
            }
          }}
          onBlur={add}
          placeholder={placeholder}
          className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white"
        />
        <button type="button" onClick={add} disabled={!value || duplicate}
          className="shrink-0 rounded-md bg-[#0F2C52] px-4 text-sm font-semibold text-white transition hover:bg-[#173A67] disabled:opacity-40">
          {t('visitor.profil.addTag')}
        </button>
      </div>
      {duplicate && <p className="text-xs text-red-600">{t('visitor.profil.tagDuplicate', { defaultValue: 'Cette valeur est déjà ajoutée.' })}</p>}
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag, index) => (
            <span key={`${tag}-${index}`} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium ${tone === 'danger' ? 'border-red-100 bg-red-50 text-red-700 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-300' : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200'}`}>
              {tone === 'danger' ? <AlertCircle className="h-3.5 w-3.5 shrink-0" /> : null}
              {tag}
              <button type="button" onClick={() => onChange(tags.filter((_, i) => i !== index))} className="opacity-60 hover:opacity-100" title={t('visitor.profil.remove')}>
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
