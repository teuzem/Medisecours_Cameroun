/**
 * Surlignage des termes de recherche dans les libellés.
 *
 * Insensible aux accents et à la casse : la comparaison se fait sur une
 * version « pliée » (NFD sans diacritiques) tandis que l'affichage reprend
 * toujours le texte original. Les occurrences sont rendues dans des <mark>
 * stylés par la charte (fond mint clair, encre navy - voir globals.css).
 */
import type { CSSProperties, ReactNode } from 'react'
import { Fragment } from 'react'

const LIGATURES: [RegExp, string][] = [
  [/œ/g, 'oe'],
  [/æ/g, 'ae'],
]

function foldChar(char: string): string {
  let folded = char
  for (const [pattern, replacement] of LIGATURES) {
    folded = folded.replace(pattern, replacement)
  }
  return folded
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/** Replie un texte complet en gardant, pour chaque caractère plié, l'index source. */
function buildFoldMap(text: string): { folded: string; map: number[] } {
  const foldedChars: string[] = []
  const map: number[] = []
  for (let index = 0; index < text.length; index += 1) {
    // Suit les paires de substitution (caractères hors plan BMP).
    const codePoint = text.codePointAt(index) as number
    const char = String.fromCodePoint(codePoint)
    const width = codePoint > 0xffff ? 2 : 1
    const folded = foldChar(char)
    if (folded !== '') {
      for (let i = 0; i < folded.length; i += 1) {
        foldedChars.push(folded[i])
        map.push(index)
      }
    }
    index += width - 1
  }
  return { folded: foldedChars.join(''), map }
}

export function foldForMatch(text: string): string {
  return buildFoldMap(text).folded
}

interface Range {
  start: number
  end: number
}

function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end)
  const merged: Range[] = []
  for (const range of sorted) {
    const last = merged[merged.length - 1]
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end)
    } else {
      merged.push({ ...range })
    }
  }
  return merged
}

const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g
const MAX_RANGES = 200

/**
 * Découpe `text` en fragments, en enveloppant les occurrences de chaque
 * terme de `query` dans <mark class="search-mark">. Les termes sont pliés
 * avant comparaison, donc « fievre » surligne « fièvre ».
 */
export function highlightText(text: string, query: string, markStyle?: CSSProperties): ReactNode {
  const trimmed = query.trim()
  if (!trimmed || !text) return text

  const tokens = trimmed
    .split(/\s+/)
    .map((token) => foldForMatch(token))
    .filter((token) => token.length > 0 && token.length <= 64)

  if (tokens.length === 0) return text

  const { folded, map } = buildFoldMap(text)

  const ranges: Range[] = []
  for (const token of tokens) {
    const matcher = new RegExp(token.replace(REGEX_SPECIALS, '\\$&'), 'g')
    let match: RegExpExecArray | null
    while ((match = matcher.exec(folded)) !== null) {
      if (match[0].length === 0) {
        matcher.lastIndex += 1
        continue
      }
      ranges.push({ start: match.index, end: match.index + match[0].length })
      if (ranges.length > MAX_RANGES) break
    }
  }

  if (ranges.length === 0) return text

  const sourceWidthAt = (index: number): number => {
    const codePoint = text.codePointAt(index) as number
    return codePoint > 0xffff ? 2 : 1
  }

  const merged = mergeRanges(ranges)
  const nodes: ReactNode[] = []
  let cursor = 0

  for (const range of merged) {
    const start = map[range.start]
    const end = map[range.end - 1] + sourceWidthAt(map[range.end - 1])
    if (start > cursor) {
      nodes.push(<Fragment key={`t-${cursor}`}>{text.slice(cursor, start)}</Fragment>)
    }
    nodes.push(
      <mark key={`m-${start}-${end}`} className="search-mark" style={markStyle}>
        {text.slice(start, end)}
      </mark>,
    )
    cursor = end
  }
  if (cursor < text.length) {
    nodes.push(<Fragment key={`t-${cursor}`}>{text.slice(cursor)}</Fragment>)
  }

  return <>{nodes}</>
}
