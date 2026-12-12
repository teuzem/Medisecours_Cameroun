'use client'

/** Barre de mise en forme flottante sur une sélection dans le composeur. */

import { useTranslation } from 'react-i18next'
import { Bold, Code2, Italic, List, ListOrdered, Quote, Strikethrough } from 'lucide-react'
import styles from './FormatToolbar.module.css'

export type FormatKind = 'bold' | 'italic' | 'strike' | 'code' | 'ordered' | 'bullet' | 'quote'

const INLINE: Partial<Record<FormatKind, string>> = {
  bold: '**',
  italic: '_',
  strike: '~~',
  code: '`',
}

const BUTTONS: Array<{ kind: FormatKind; icon: typeof Bold; key: string }> = [
  { kind: 'bold', icon: Bold, key: 'stories.editor.bold' },
  { kind: 'italic', icon: Italic, key: 'stories.editor.italic' },
  { kind: 'strike', icon: Strikethrough, key: 'stories.editor.strike' },
  { kind: 'code', icon: Code2, key: 'stories.editor.code' },
  { kind: 'ordered', icon: ListOrdered, key: 'stories.editor.ordered' },
  { kind: 'bullet', icon: List, key: 'stories.editor.bullet' },
  { kind: 'quote', icon: Quote, key: 'stories.editor.quote' },
]

export default function FormatToolbar({ draft, start, end, onApply, inline = false }: {
  draft: string
  start: number
  end: number
  onApply: (next: string, selectionStart: number, selectionEnd: number) => void
  /** Rendu dans un conteneur positionné par l’appelant (légende de l’éditeur). */
  inline?: boolean
}) {
  const { t } = useTranslation()

  // Format actif sur la sélection : marqueurs autour ou juste à l’extérieur du texte sélectionné.
  const isActive = (kind: FormatKind): boolean => {
    const token = INLINE[kind]
    if (!token) return false
    const selected = draft.slice(start, end)
    if (selected.length > token.length * 2 && selected.startsWith(token) && selected.endsWith(token)) return true
    // Marqueurs possiblement imbriqués autour de la sélection (ex. **_texte_**).
    const preRun = draft.slice(0, start).match(/(?:\*\*|~~|_|`)+$/)?.[0] ?? ''
    const sufRun = draft.slice(end).match(/^(?:\*\*|~~|_|`)+/)?.[0] ?? ''
    return preRun.includes(token) && sufRun.includes(token)
  }

  const codeActive = isActive('code')

  const apply = (kind: FormatKind) => {
    const token = INLINE[kind]
    if (token) {
      const selected = draft.slice(start, end)
      const escapeToken = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const prefix = draft.slice(0, start)
      const suffix = draft.slice(end)
      const markerClass = '[*_~`]'
      const surrounding = new RegExp(`${escapeToken(token)}${markerClass}*$`).test(prefix)
        && new RegExp(`^${markerClass}*${escapeToken(token)}`).test(suffix)
      const hasToken = selected.startsWith(token) && selected.endsWith(token) && selected.length > token.length * 2
      if (hasToken) {
        const inner = selected.slice(token.length, selected.length - token.length)
        onApply(draft.slice(0, start) + inner + draft.slice(end), start, start + inner.length)
        return
      }
      if (surrounding) {
        const prefixIndex = prefix.lastIndexOf(token)
        const suffixIndex = suffix.indexOf(token)
        const before = prefix.slice(0, prefixIndex) + prefix.slice(prefixIndex + token.length)
        const after = suffix.slice(0, suffixIndex) + suffix.slice(suffixIndex + token.length)
        const next = before + selected + after
        onApply(next, before.length, before.length + selected.length)
        return
      }
      if (selected.length === 0) {
        onApply(draft.slice(0, start) + token + token + draft.slice(end), start + token.length, start + token.length)
        return
      }
      onApply(
        draft.slice(0, start) + token + selected + token + draft.slice(end),
        start + token.length,
        end + token.length,
      )
      return
    }

    const lineStart = draft.lastIndexOf('\n', Math.max(0, start - 1)) + 1
    const nextBreak = draft.indexOf('\n', end)
    const lineEnd = nextBreak < 0 ? draft.length : nextBreak
    const lines = draft.slice(lineStart, lineEnd).split('\n')
    const prefixOf = (line: string) => kind === 'quote' ? /^>\s?/ : kind === 'bullet' ? /^[-*]\s+/ : /^\d+\.\s+/
    const prefixFor = (index: number) => kind === 'quote' ? '> ' : kind === 'bullet' ? '- ' : `${index + 1}. `
    const allMarked = lines.every((line) => prefixOf(line).test(line))
    const updated = lines.map((line, index) => allMarked
      ? line.replace(prefixOf(line), '')
      : prefixOf(line).test(line) ? line : prefixFor(index) + line)
    const text = updated.join('\n')
    const next = draft.slice(0, lineStart) + text + draft.slice(lineEnd)
    onApply(next, lineStart, lineStart + text.length)
  }

  return (
    <div className={`${styles.toolbar} ${inline ? styles.toolbarInline : ''}`} onMouseDown={(event) => event.preventDefault()}>
      {BUTTONS.map(({ kind, icon: Icon, key }) => {
        const active = isActive(kind)
        // Le code (monospace) exclut gras et italique, comme sur WhatsApp.
        const disabledByCode = codeActive && (kind === 'bold' || kind === 'italic')
        return (
          <button
            key={kind}
            type="button"
            className={`${styles.button} ${active ? styles.buttonOn : ''}`}
            title={t(key)}
            aria-label={t(key)}
            aria-pressed={active}
            disabled={disabledByCode}
            onClick={() => apply(kind)}
          >
            <Icon size={17} strokeWidth={kind === 'bold' ? 3 : 2.5} />
          </button>
        )
      })}
    </div>
  )
}
