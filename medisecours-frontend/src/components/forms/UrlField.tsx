'use client'

import { useMemo, useState } from 'react'
import {
  AlertCircle,
  AtSign,
  Briefcase,
  Camera,
  Check,
  Globe,
  Music2,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { checkUrl, type UrlKind } from '@/lib/urlValidation'

const ICONS: Record<UrlKind, LucideIcon> = {
  website: Globe,
  linkedin: Briefcase,
  facebook: Users,
  instagram: Camera,
  x: AtSign,
  tiktok: Music2,
  youtube: Video,
}

const PLACEHOLDERS: Record<UrlKind, string> = {
  website: 'https://www.exemple.cm',
  linkedin: 'linkedin.com/in/votre-profil',
  facebook: 'facebook.com/votre-page',
  instagram: 'instagram.com/votre-compte',
  x: 'x.com/votre-compte',
  tiktok: 'tiktok.com/@votre-compte',
  youtube: 'youtube.com/@votre-chaine',
}

type Props = {
  kind: UrlKind
  value: string
  onChange: (value: string) => void
  label?: string
  error?: string
  hint?: string
  placeholder?: string
  inputClass?: string
  id?: string
  disabled?: boolean
  required?: boolean
  onBlur?: () => void
}

/** Site web ou réseau social validé et normalisé en temps réel. */
export default function UrlField({
  kind,
  value,
  onChange,
  label,
  error,
  hint,
  placeholder,
  inputClass = '',
  id,
  disabled = false,
  required = false,
  onBlur,
}: Props) {
  const { t } = useTranslation()
  const [touched, setTouched] = useState(false)
  const Icon = ICONS[kind]
  const check = useMemo(() => checkUrl(value, kind), [kind, value])
  const invalid = check.state === 'invalid' && (touched || value.trim().length > 7)
  const valid = check.state === 'valid'
  const fieldId = id ?? `url-${kind}`

  const message = error || (invalid
    ? check.state === 'invalid' && check.reason === 'host'
      ? t('visitor.fields.urlWrongHost', { kind: t(`visitor.fields.kind_${kind}`) })
      : check.state === 'invalid' && check.reason === 'path'
        ? t('visitor.fields.urlMissingPath')
        : t('visitor.fields.urlInvalid')
    : valid
      ? t('visitor.fields.urlValid')
      : hint ?? '')

  return (
    <div>
      {label ? (
        <label htmlFor={fieldId} className="mb-1.5 block text-xs font-semibold text-[#33475B] dark:text-white/70">
          {label}
          {required ? <span className="ml-0.5 text-[#B23A2E]">*</span> : null}
        </label>
      ) : null}
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A97A8]" aria-hidden="true" />
        <input
          id={fieldId}
          value={value}
          onChange={(event) => {
            const raw = event.target.value
            const result = checkUrl(raw, kind)
            onChange(result.state === 'valid' ? result.url : raw)
          }}
          onBlur={() => {
            setTouched(true)
            onBlur?.()
          }}
          disabled={disabled}
          required={required}
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          aria-invalid={Boolean(error || invalid)}
          placeholder={placeholder ?? PLACEHOLDERS[kind]}
          className={`${inputClass} pl-10`}
        />
      </div>
      {message ? (
        <p
          className={`mt-1.5 flex items-start gap-1.5 text-[11px] leading-4 ${
            error || invalid
              ? 'text-[#B23A2E]'
              : valid
                ? 'text-[#14735A]'
                : 'text-[#6B7C93] dark:text-white/45'
          }`}
        >
          {valid && !error ? <Check className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /> : null}
          {invalid && !error ? <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /> : null}
          {message}
        </p>
      ) : null}
    </div>
  )
}
