'use client'

import type { CatalogueOption } from '../../hooks/useMedicalCatalogue'

/**
 * Select alimenté par un catalogue de référence. La valeur courante est
 * toujours conservée dans la liste, même si elle vient d'une donnée
 * personnalisée, afin de ne jamais perdre l'information en édition.
 */
export default function CatalogueSelect({
  value,
  onChange,
  options,
  placeholder,
  className = '',
  id,
  required = false,
  disabled = false,
}: {
  value: string
  onChange: (value: string) => void
  options: CatalogueOption[]
  placeholder?: string
  className?: string
  id?: string
  required?: boolean
  disabled?: boolean
}) {
  const known = options.some((option) => option.value === value)
  const all = !value || known ? options : [{ value, label: value }, ...options]

  return (
    <select
      id={id}
      value={value}
      required={required}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-mint-500 dark:border-white/10 dark:bg-white/5 dark:text-white ${className}`}
    >
      <option value="">{placeholder ?? '—'}</option>
      {all.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  )
}
