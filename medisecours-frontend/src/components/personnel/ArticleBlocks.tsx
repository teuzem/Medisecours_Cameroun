'use client'

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ArticleBloc } from '@/lib/personnelActivity'
import 'katex/dist/katex.min.css'
import styles from './ArticleBlocks.module.css'

export function LatexFormula({ latex }: { latex: string }) {
  const [html, setHtml] = useState('')

  useEffect(() => {
    let cancelled = false
    void import('katex')
      .then((module) => {
        if (cancelled) return
        const katex = module.default ?? module
        try {
          setHtml(katex.renderToString(latex, {
            displayMode: true,
            throwOnError: false,
            trust: false,
            strict: 'ignore',
          }))
        } catch {
          setHtml('')
        }
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [latex])

  if (!html) return <code className={styles.latexSource}>{latex}</code>
  return <div className={styles.latex} dangerouslySetInnerHTML={{ __html: html }} />
}

function ArticleChart({ titre, donnees }: { titre?: string | null; donnees: { label: string; valeur: number }[] }) {
  const maximum = useMemo(
    () => Math.max(1, ...donnees.map((point) => Math.abs(point.valeur))),
    [donnees],
  )
  return (
    <figure className={styles.figure}>
      {titre ? <figcaption className={`${styles.figureCaption} mb-2`}>{titre}</figcaption> : null}
      <div className={styles.chart}>
        {donnees.map((point, index) => {
          const negative = point.valeur < 0
          return (
            <div key={`${point.label}-${index}`} className={styles.chartRow}>
              <span className={styles.chartLabel}>{point.label}</span>
              <span className={styles.chartTrack} aria-hidden="true">
                <span
                  className={`${styles.chartFill} ${negative ? styles.chartFillNegative : ''}`}
                  style={{ width: `${Math.max(2, Math.round(Math.abs(point.valeur) / maximum * 100))}%` }}
                />
              </span>
              <span className={styles.chartValue}>{new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(point.valeur)}</span>
            </div>
          )
        })}
      </div>
    </figure>
  )
}

export function ArticleBlocksView({ blocs }: { blocs?: ArticleBloc[] | null }) {
  const { t } = useTranslation()
  if (!blocs?.length) return null

  return (
    <div className={styles.body}>
      {blocs.map((bloc, index) => {
        const key = `${bloc.type}-${index}`
        switch (bloc.type) {
          case 'paragraphe':
            return <p key={key} className={styles.paragraph}>{bloc.texte}</p>
          case 'titre':
            return bloc.niveau === 2
              ? <h3 key={key} className={styles.heading2}>{bloc.texte}</h3>
              : <h4 key={key} className={styles.heading3}>{bloc.texte}</h4>
          case 'liste': {
            const items = bloc.items.filter((item) => item.trim() !== '')
            if (!items.length) return null
            const ListTag = bloc.ordonnee ? 'ol' : 'ul'
            return (
              <ListTag key={key} className={`${styles.list} ${bloc.ordonnee ? styles.listOrdered : ''}`}>
                {items.map((item, position) => <li key={position}>{item}</li>)}
              </ListTag>
            )
          }
          case 'citation':
            return (
              <blockquote key={key} className={styles.quote}>
                <p>{bloc.texte}</p>
                {bloc.auteur ? <cite>{bloc.auteur}</cite> : null}
              </blockquote>
            )
          case 'code':
            return (
              <figure key={key} className={styles.figure}>
                <div className={styles.code}>
                  <div className={styles.codeHead}>
                    <span>{bloc.langage || t('personnel.profil.activite.blocs.code')}</span>
                    <span>{t('personnel.profil.activite.blocs.extraitCode')}</span>
                  </div>
                  <pre><code>{bloc.code}</code></pre>
                </div>
              </figure>
            )
          case 'tableau':
            if (!bloc.entetes.length) return null
            return (
              <figure key={key} className={styles.figure}>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>{bloc.entetes.map((entete, position) => <th key={position} scope="col">{entete}</th>)}</tr>
                    </thead>
                    <tbody>
                      {bloc.lignes.map((ligne, row) => (
                        <tr key={row}>
                          {ligne.map((cellule, position) => <td key={position}>{cellule}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {bloc.legende ? <figcaption className={styles.figureCaption}>{bloc.legende}</figcaption> : null}
              </figure>
            )
          case 'formule':
            return (
              <figure key={key} className={styles.figure}>
                <LatexFormula latex={bloc.latex} />
                {bloc.legende ? <figcaption className={styles.figureCaption}>{bloc.legende}</figcaption> : null}
              </figure>
            )
          case 'graphique':
            if (bloc.donnees.length < 2) return null
            return <ArticleChart key={key} titre={bloc.titre} donnees={bloc.donnees} />
          default:
            return null
        }
      })}
    </div>
  )
}
