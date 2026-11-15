'use client'

import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Code2,
  Heading2,
  List,
  Plus,
  Quote,
  Sigma,
  Table2,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ARTICLE_BLOC_TYPES, type ArticleBloc, type ArticleBlocType } from '@/lib/personnelActivity'
import { LatexFormula } from './ArticleBlocks'
import styles from './ArticleBlocks.module.css'

const BLOC_ICONS: Record<ArticleBlocType, LucideIcon> = {
  paragraphe: AlignLeft,
  titre: Heading2,
  liste: List,
  citation: Quote,
  code: Code2,
  tableau: Table2,
  formule: Sigma,
  graphique: BarChart3,
}

function createBloc(type: ArticleBlocType): ArticleBloc {
  switch (type) {
    case 'titre':
      return { type: 'titre', niveau: 2, texte: '' }
    case 'liste':
      return { type: 'liste', ordonnee: false, items: [''] }
    case 'citation':
      return { type: 'citation', texte: '', auteur: '' }
    case 'code':
      return { type: 'code', langage: '', code: '' }
    case 'tableau':
      return { type: 'tableau', entetes: ['', ''], lignes: [['', '']], legende: '' }
    case 'formule':
      return { type: 'formule', latex: '', legende: '' }
    case 'graphique':
      return {
        type: 'graphique',
        titre: '',
        donnees: [{ label: '', valeur: 0 }, { label: '', valeur: 0 }],
      }
    default:
      return { type: 'paragraphe', texte: '' }
  }
}

function replaceAt<T>(items: T[], index: number, value: T): T[] {
  return items.map((item, position) => position === index ? value : item)
}

function removeAt<T>(items: T[], index: number): T[] {
  return items.filter((_, position) => position !== index)
}

function moveAt<T>(items: T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length) return items
  const copy = [...items]
  const [item] = copy.splice(from, 1)
  copy.splice(to, 0, item)
  return copy
}

export default function ArticleBodyEditor({ blocs, onChange, disabled = false }: {
  blocs: ArticleBloc[]
  onChange: (blocs: ArticleBloc[]) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const label = (type: ArticleBlocType) => t(`personnel.profil.activite.blocs.${type}`)

  const update = (index: number, next: ArticleBloc) => onChange(replaceAt(blocs, index, next))
  const remove = (index: number) => onChange(removeAt(blocs, index))
  const move = (index: number, direction: -1 | 1) => onChange(moveAt(blocs, index, index + direction))

  return (
    <div className={styles.editor}>
      <p className={styles.hint}>
        {t('personnel.profil.activite.blocs.aide', {
          defaultValue: 'Structurez votre article en blocs : titres, listes, tableaux, formules et extraits de code.',
        })}
      </p>

      {blocs.length === 0 ? (
        <p className={styles.empty}>
          {t('personnel.profil.activite.blocs.vide', { defaultValue: 'Aucun bloc pour le moment. Ajoutez-en un ci-dessous.' })}
        </p>
      ) : (
        <div className={styles.blocList}>
          {blocs.map((bloc, index) => {
            const Icon = BLOC_ICONS[bloc.type]
            const removeLabel = t('personnel.profil.activite.blocs.supprimerBloc', {
              bloc: label(bloc.type),
              defaultValue: 'Supprimer le bloc {{bloc}}',
            })
            return (
              <section key={index} className={styles.bloc} aria-label={label(bloc.type)}>
                <div className={styles.blocHead}>
                  <span className={styles.blocLabel}>
                    <Icon aria-hidden="true" className="mr-1 inline h-3 w-3" />
                    {label(bloc.type)}
                  </span>
                  <div className={styles.blocTools}>
                    <button type="button" className={styles.tool} disabled={disabled || index === 0}
                      aria-label={t('personnel.profil.activite.blocs.monter', { defaultValue: 'Monter ce bloc' })}
                      onClick={() => move(index, -1)}>
                      <ArrowUp aria-hidden="true" />
                    </button>
                    <button type="button" className={styles.tool} disabled={disabled || index === blocs.length - 1}
                      aria-label={t('personnel.profil.activite.blocs.descendre', { defaultValue: 'Descendre ce bloc' })}
                      onClick={() => move(index, 1)}>
                      <ArrowDown aria-hidden="true" />
                    </button>
                    <button type="button" className={styles.tool} disabled={disabled} aria-label={removeLabel}
                      onClick={() => remove(index)}>
                      <Trash2 aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {bloc.type === 'paragraphe' ? (
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.paragrapheTexte', { defaultValue: 'Paragraphe' })}</span>
                    <textarea className={`${styles.textarea} ${styles.input}`} rows={4} maxLength={5000} disabled={disabled}
                      value={bloc.texte} onChange={(event) => update(index, { ...bloc, texte: event.target.value })} />
                  </label>
                ) : null}

                {bloc.type === 'titre' ? (
                  <div className={styles.row}>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.niveau', { defaultValue: 'Niveau' })}</span>
                      <select className={styles.input} disabled={disabled} value={bloc.niveau}
                        onChange={(event) => update(index, { ...bloc, niveau: Number(event.target.value) === 3 ? 3 : 2 })}>
                        <option value={2}>H2</option>
                        <option value={3}>H3</option>
                      </select>
                    </label>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.titreTexte', { defaultValue: 'Intitulé du sous-titre' })}</span>
                      <input className={styles.input} maxLength={200} disabled={disabled} value={bloc.texte}
                        onChange={(event) => update(index, { ...bloc, texte: event.target.value })} />
                    </label>
                  </div>
                ) : null}

                {bloc.type === 'liste' ? (
                  <>
                    <label className={styles.inline}>
                      <input type="checkbox" disabled={disabled} checked={Boolean(bloc.ordonnee)}
                        onChange={(event) => update(index, { ...bloc, ordonnee: event.target.checked })} />
                      {t('personnel.profil.activite.blocs.listeOrdonnee', { defaultValue: 'Liste numérotée' })}
                    </label>
                    <div className={styles.repeater}>
                      {bloc.items.map((item, position) => (
                        <div key={position} className={styles.repeaterRow}>
                          <input className={styles.input} maxLength={500} disabled={disabled} value={item}
                            placeholder={t('personnel.profil.activite.blocs.elementListe', { n: position + 1, defaultValue: 'Élément {{n}}' })}
                            onChange={(event) => update(index, {
                              ...bloc,
                              items: replaceAt(bloc.items, position, event.target.value),
                            })} />
                          <button type="button" className={styles.tool} disabled={disabled || bloc.items.length <= 1}
                            aria-label={t('personnel.profil.activite.blocs.retirerElement', { defaultValue: 'Retirer cet élément' })}
                            onClick={() => update(index, { ...bloc, items: removeAt(bloc.items, position) })}>
                            <Trash2 aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                      {bloc.items.length < 20 ? (
                        <button type="button" className={styles.smallButton} disabled={disabled}
                          onClick={() => update(index, { ...bloc, items: [...bloc.items, ''] })}>
                          <Plus aria-hidden="true" />{t('personnel.profil.activite.blocs.ajouterElement', { defaultValue: 'Ajouter un élément' })}
                        </button>
                      ) : null}
                    </div>
                  </>
                ) : null}

                {bloc.type === 'citation' ? (
                  <>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.citationTexte', { defaultValue: 'Citation' })}</span>
                      <textarea className={`${styles.textarea} ${styles.input}`} rows={3} maxLength={1000} disabled={disabled}
                        value={bloc.texte} onChange={(event) => update(index, { ...bloc, texte: event.target.value })} />
                    </label>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.citationAuteur', { defaultValue: 'Auteur (facultatif)' })}</span>
                      <input className={styles.input} maxLength={120} disabled={disabled} value={bloc.auteur ?? ''}
                        onChange={(event) => update(index, { ...bloc, auteur: event.target.value })} />
                    </label>
                  </>
                ) : null}

                {bloc.type === 'code' ? (
                  <div className={styles.row}>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.langage', { defaultValue: 'Langage (facultatif)' })}</span>
                      <input className={styles.input} maxLength={30} disabled={disabled} value={bloc.langage ?? ''}
                        placeholder="python, sql, bash…"
                        onChange={(event) => update(index, { ...bloc, langage: event.target.value })} />
                    </label>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.extraitCode', { defaultValue: 'Extrait de code' })}</span>
                      <textarea className={`${styles.textarea} ${styles.input} ${styles.codeInput}`} rows={7} maxLength={8000} disabled={disabled}
                        value={bloc.code} spellCheck={false}
                        onChange={(event) => update(index, { ...bloc, code: event.target.value })} />
                    </label>
                  </div>
                ) : null}

                {bloc.type === 'tableau' ? (
                  <>
                    <div className={styles.tableGrid}>
                      <div className={styles.tableGridRow}>
                        {bloc.entetes.map((entete, position) => (
                          <input key={position} className={styles.input} maxLength={120} disabled={disabled} value={entete}
                            placeholder={t('personnel.profil.activite.blocs.colonne', { n: position + 1, defaultValue: 'Colonne {{n}}' })}
                            aria-label={t('personnel.profil.activite.blocs.colonne', { n: position + 1, defaultValue: 'Colonne {{n}}' })}
                            onChange={(event) => update(index, {
                              ...bloc,
                              entetes: replaceAt(bloc.entetes, position, event.target.value),
                            })} />
                        ))}
                      </div>
                      {bloc.lignes.map((ligne, row) => (
                        <div key={row} className={styles.tableGridRow}>
                          {ligne.map((cellule, position) => (
                            <input key={position} className={styles.input} maxLength={300} disabled={disabled} value={cellule}
                              aria-label={t('personnel.profil.activite.blocs.cellule', { ligne: row + 1, colonne: position + 1, defaultValue: 'Ligne {{ligne}}, colonne {{colonne}}' })}
                              onChange={(event) => update(index, {
                                ...bloc,
                                lignes: replaceAt(bloc.lignes, row, replaceAt(ligne, position, event.target.value)),
                              })} />
                          ))}
                        </div>
                      ))}
                    </div>
                    <div className={styles.palette}>
                      {bloc.entetes.length < 8 ? (
                        <button type="button" className={styles.smallButton} disabled={disabled}
                          onClick={() => update(index, {
                            ...bloc,
                            entetes: [...bloc.entetes, ''],
                            lignes: bloc.lignes.map((ligne) => [...ligne, '']),
                          })}>
                          <Plus aria-hidden="true" />{t('personnel.profil.activite.blocs.ajouterColonne', { defaultValue: 'Colonne' })}
                        </button>
                      ) : null}
                      {bloc.entetes.length > 1 ? (
                        <button type="button" className={styles.smallButton} disabled={disabled}
                          onClick={() => update(index, {
                            ...bloc,
                            entetes: bloc.entetes.slice(0, -1),
                            lignes: bloc.lignes.map((ligne) => ligne.slice(0, -1)),
                          })}>
                          <Trash2 aria-hidden="true" />{t('personnel.profil.activite.blocs.retirerColonne', { defaultValue: 'Dernière colonne' })}
                        </button>
                      ) : null}
                      {bloc.lignes.length < 40 ? (
                        <button type="button" className={styles.smallButton} disabled={disabled}
                          onClick={() => update(index, {
                            ...bloc,
                            lignes: [...bloc.lignes, bloc.entetes.map(() => '')],
                          })}>
                          <Plus aria-hidden="true" />{t('personnel.profil.activite.blocs.ajouterLigne', { defaultValue: 'Ligne' })}
                        </button>
                      ) : null}
                      {bloc.lignes.length > 0 ? (
                        <button type="button" className={styles.smallButton} disabled={disabled}
                          onClick={() => update(index, { ...bloc, lignes: bloc.lignes.slice(0, -1) })}>
                          <Trash2 aria-hidden="true" />{t('personnel.profil.activite.blocs.retirerLigne', { defaultValue: 'Dernière ligne' })}
                        </button>
                      ) : null}
                    </div>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.legende', { defaultValue: 'Légende (facultatif)' })}</span>
                      <input className={styles.input} maxLength={160} disabled={disabled} value={bloc.legende ?? ''}
                        onChange={(event) => update(index, { ...bloc, legende: event.target.value })} />
                    </label>
                  </>
                ) : null}

                {bloc.type === 'formule' ? (
                  <>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.formuleLatex', { defaultValue: 'Formule LaTeX' })}</span>
                      <textarea className={`${styles.textarea} ${styles.input} ${styles.codeInput}`} rows={3} maxLength={1000} disabled={disabled}
                        value={bloc.latex} spellCheck={false}
                        placeholder={'\\frac{a}{b} = \\sqrt{c}'}
                        onChange={(event) => update(index, { ...bloc, latex: event.target.value })} />
                    </label>
                    {bloc.latex.trim() ? <LatexFormula latex={bloc.latex} /> : null}
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.legende', { defaultValue: 'Légende (facultatif)' })}</span>
                      <input className={styles.input} maxLength={160} disabled={disabled} value={bloc.legende ?? ''}
                        onChange={(event) => update(index, { ...bloc, legende: event.target.value })} />
                    </label>
                  </>
                ) : null}

                {bloc.type === 'graphique' ? (
                  <>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>{t('personnel.profil.activite.blocs.titreGraphique', { defaultValue: 'Titre du graphique (facultatif)' })}</span>
                      <input className={styles.input} maxLength={160} disabled={disabled} value={bloc.titre ?? ''}
                        onChange={(event) => update(index, { ...bloc, titre: event.target.value })} />
                    </label>
                    <div className={styles.repeater}>
                      {bloc.donnees.map((point, position) => (
                        <div key={position} className={styles.repeaterRow}>
                          <input className={styles.input} maxLength={60} disabled={disabled} value={point.label}
                            aria-label={t('personnel.profil.activite.blocs.libelleValeur', { n: position + 1, defaultValue: 'Libellé {{n}}' })}
                            placeholder={t('personnel.profil.activite.blocs.libelle', { defaultValue: 'Libellé' })}
                            onChange={(event) => update(index, {
                              ...bloc,
                              donnees: replaceAt(bloc.donnees, position, { ...point, label: event.target.value }),
                            })} />
                          <input type="number" className={styles.input} style={{ maxWidth: '7rem' }} disabled={disabled} value={point.valeur}
                            aria-label={t('personnel.profil.activite.blocs.valeur', { n: position + 1, defaultValue: 'Valeur {{n}}' })}
                            onChange={(event) => update(index, {
                              ...bloc,
                              donnees: replaceAt(bloc.donnees, position, {
                                ...point,
                                valeur: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : 0,
                              }),
                            })} />
                          <button type="button" className={styles.tool} disabled={disabled || bloc.donnees.length <= 2}
                            aria-label={t('personnel.profil.activite.blocs.retirerValeur', { defaultValue: 'Retirer cette valeur' })}
                            onClick={() => update(index, { ...bloc, donnees: removeAt(bloc.donnees, position) })}>
                            <Trash2 aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                      {bloc.donnees.length < 12 ? (
                        <button type="button" className={styles.smallButton} disabled={disabled}
                          onClick={() => update(index, { ...bloc, donnees: [...bloc.donnees, { label: '', valeur: 0 }] })}>
                          <Plus aria-hidden="true" />{t('personnel.profil.activite.blocs.ajouterValeur', { defaultValue: 'Ajouter une valeur' })}
                        </button>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </section>
            )
          })}
        </div>
      )}

      <div className={styles.palette}>
        <span className={styles.paletteTitle}>{t('personnel.profil.activite.blocs.ajouterBloc', { defaultValue: 'Ajouter un bloc' })}</span>
        {ARTICLE_BLOC_TYPES.map((type) => {
          const Icon = BLOC_ICONS[type]
          return (
            <button key={type} type="button" className={styles.paletteButton} disabled={disabled}
              onClick={() => onChange([...blocs, createBloc(type)])}>
              <Icon aria-hidden="true" />
              {label(type)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
