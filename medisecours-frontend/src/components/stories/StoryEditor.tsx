'use client'

import { useCallback, useState } from 'react'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  Code2,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Loader2,
  Minus,
  Palette,
  Quote,
  Redo2,
  Save,
  Send,
  Strikethrough,
  Table2,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Video,
  X,
} from 'lucide-react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { TextStyle } from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import FontFamily from '@tiptap/extension-font-family'
import Placeholder from '@tiptap/extension-placeholder'
import Image from '@tiptap/extension-image'
import { Table } from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Youtube from '@tiptap/extension-youtube'
import CharacterCount from '@tiptap/extension-character-count'
import Typography from '@tiptap/extension-typography'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import { EMPTY_DOC, type Story, type TiptapDoc } from '../../lib/stories'
import CoverDropzone from './CoverDropzone'

type Props = {
  story?: Story | null
  onSaved?: (story: Story, published: boolean) => void
  onCancel?: () => void
}

const TEXT_COLORS = ['#1A3958', '#3085A2', '#E33745', '#2F8663', '#8B5CF6', '#B45309', '#111827']
const HIGHLIGHTS = ['#FDE68A', '#A7F3D0', '#BFDBFE', '#FECACA']
const FONTS = [
  { label: 'Source Sans 3', value: '"Source Sans 3", sans-serif' },
  { label: 'Archivo', value: 'Archivo, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Courier New', value: '"Courier New", monospace' },
]

function Tool({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`story-tool ${active ? 'is-active' : ''}`}
    >
      {children}
    </button>
  )
}

function Divider() {
  return <span className="mx-1 h-5 w-px shrink-0 bg-[#E1E8ED]" aria-hidden="true" />
}

function PromptPopover({
  label,
  placeholder,
  onConfirm,
  onClose,
  confirmLabel,
}: {
  label: string
  placeholder: string
  onConfirm: (value: string) => void
  onClose: () => void
  confirmLabel?: string
}) {
  const [value, setValue] = useState('')
  return (
    <div className="story-popover" role="dialog" aria-label={label}>
      <div className="story-popover-head">
        <span>{label}</span>
        <button type="button" onClick={onClose} aria-label="Fermer"><X className="h-3.5 w-3.5" /></button>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (value.trim()) onConfirm(value.trim()) }} className="flex gap-2 p-2.5">
        <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} className="min-w-0 flex-1 border border-[#DCE4EA] px-2 py-1.5 text-[12px] outline-none focus:border-[#3085A2]" />
        <button type="submit" className="bg-[#1A3958] px-3 text-[11px] font-bold text-white">{confirmLabel ?? 'OK'}</button>
      </form>
    </div>
  )
}

function EditorToolbar({ editor, onPreview }: { editor: Editor; onPreview: () => void }) {
  const [popover, setPopover] = useState<'link' | 'image' | 'youtube' | 'color' | null>(null)

  const promptLink = () => {
    const previous = (editor.getAttributes('link').href as string | undefined) ?? ''
    setPopover('link')
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('.story-popover input')
      if (input) input.value = previous
    }, 0)
  }

  return (
    <div className="story-toolbar relative flex flex-wrap items-center gap-0.5 border-b border-[#E5EBEF] bg-white px-3 py-2">
      <select
        aria-label="Style de paragraphe"
        value={editor.isActive('heading', { level: 1 }) ? 'h1' : editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : 'p'}
        onChange={(e) => {
          const v = e.target.value
          if (v === 'p') editor.chain().focus().setParagraph().run()
          else editor.chain().focus().setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run()
        }}
        className="story-select"
      >
        <option value="p">Paragraphe</option>
        <option value="h1">Titre 1</option>
        <option value="h2">Titre 2</option>
        <option value="h3">Titre 3</option>
      </select>
      <select
        aria-label="Police"
        value={editor.getAttributes('textStyle').fontFamily ?? ''}
        onChange={(e) => {
          if (e.target.value) editor.chain().focus().setFontFamily(e.target.value).run()
          else editor.chain().focus().unsetFontFamily().run()
        }}
        className="story-select"
      >
        <option value="">Police</option>
        {FONTS.map((f) => <option key={f.label} value={f.value}>{f.label}</option>)}
      </select>
      <Divider />
      <Tool label="Gras" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="h-3.5 w-3.5" /></Tool>
      <Tool label="Italique" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="h-3.5 w-3.5" /></Tool>
      <Tool label="Souligné" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon className="h-3.5 w-3.5" /></Tool>
      <Tool label="Barré" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough className="h-3.5 w-3.5" /></Tool>
      <Tool label="Surligner" active={editor.isActive('highlight')} onClick={() => setPopover(popover === 'color' ? null : 'color')}><Highlighter className="h-3.5 w-3.5" /></Tool>
      <Divider />
      <Tool label="Titre 1" active={editor.isActive('heading', { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}><Heading1 className="h-3.5 w-3.5" /></Tool>
      <Tool label="Titre 2" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="h-3.5 w-3.5" /></Tool>
      <Tool label="Titre 3" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 className="h-3.5 w-3.5" /></Tool>
      <Divider />
      <Tool label="Liste à puces" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}><List className="h-3.5 w-3.5" /></Tool>
      <Tool label="Liste numérotée" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered className="h-3.5 w-3.5" /></Tool>
      <Tool label="Liste de tâches" active={editor.isActive('taskList')} onClick={() => editor.chain().focus().toggleTaskList().run()}><ListChecks className="h-3.5 w-3.5" /></Tool>
      <Tool label="Citation" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote className="h-3.5 w-3.5" /></Tool>
      <Tool label="Bloc de code" active={editor.isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()}><Code2 className="h-3.5 w-3.5" /></Tool>
      <Divider />
      <Tool label="Aligner à gauche" active={editor.isActive({ textAlign: 'left' })} onClick={() => editor.chain().focus().setTextAlign('left').run()}><AlignLeft className="h-3.5 w-3.5" /></Tool>
      <Tool label="Centrer" active={editor.isActive({ textAlign: 'center' })} onClick={() => editor.chain().focus().setTextAlign('center').run()}><AlignCenter className="h-3.5 w-3.5" /></Tool>
      <Tool label="Aligner à droite" active={editor.isActive({ textAlign: 'right' })} onClick={() => editor.chain().focus().setTextAlign('right').run()}><AlignRight className="h-3.5 w-3.5" /></Tool>
      <Tool label="Justifier" active={editor.isActive({ textAlign: 'justify' })} onClick={() => editor.chain().focus().setTextAlign('justify').run()}><AlignJustify className="h-3.5 w-3.5" /></Tool>
      <Divider />
      <Tool label="Lien" active={editor.isActive('link')} onClick={promptLink}><Link2 className="h-3.5 w-3.5" /></Tool>
      <Tool label="Image" onClick={() => setPopover('image')}><ImagePlus className="h-3.5 w-3.5" /></Tool>
      <Tool label="Vidéo YouTube" onClick={() => setPopover('youtube')}><Video className="h-3.5 w-3.5" /></Tool>
      <Tool label="Tableau" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 className="h-3.5 w-3.5" /></Tool>
      <Tool label="Ligne de séparation" onClick={() => editor.chain().focus().setHorizontalRule().run()}><Minus className="h-3.5 w-3.5" /></Tool>
      <Divider />
      <Tool label="Annuler" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><Undo2 className="h-3.5 w-3.5" /></Tool>
      <Tool label="Rétablir" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><Redo2 className="h-3.5 w-3.5" /></Tool>
      <button type="button" onClick={onPreview} className="story-tool ml-auto gap-1.5 px-2.5 text-[11px] font-bold"><Eye className="h-3.5 w-3.5" /> Aperçu</button>

      {popover === 'link' && (
        <PromptPopover
          label="Ajouter un lien"
          placeholder="https://exemple.com"
          onClose={() => setPopover(null)}
          onConfirm={(value) => {
            if (value === '') editor.chain().focus().unsetLink().run()
            else editor.chain().focus().extendMarkRange('link').setLink({ href: value }).run()
            setPopover(null)
          }}
        />
      )}
      {popover === 'image' && (
        <PromptPopover
          label="Insérer une image"
          placeholder="https://exemple.com/image.jpg"
          onClose={() => setPopover(null)}
          onConfirm={(value) => {
            editor.chain().focus().setImage({ src: value }).run()
            setPopover(null)
          }}
        />
      )}
      {popover === 'youtube' && (
        <PromptPopover
          label="Vidéo YouTube"
          placeholder="https://www.youtube.com/watch?v=…"
          onClose={() => setPopover(null)}
          onConfirm={(value) => {
            try { editor.chain().focus().setYoutubeVideo({ src: value }).run() } catch { /* URL invalide */ }
            setPopover(null)
          }}
        />
      )}
      {popover === 'color' && (
        <div className="story-popover" role="dialog" aria-label="Couleurs">
          <div className="story-popover-head"><span>Couleur du texte</span><button type="button" onClick={() => setPopover(null)} aria-label="Fermer"><X className="h-3.5 w-3.5" /></button></div>
          <div className="p-2.5">
            <div className="flex flex-wrap gap-1.5">
              {TEXT_COLORS.map((color) => (
                <button key={color} type="button" title={color} onClick={() => { editor.chain().focus().setColor(color).run(); setPopover(null) }} className="h-6 w-6 border border-white shadow-sm" style={{ backgroundColor: color }} />
              ))}
              <button type="button" title="Réinitialiser" onClick={() => { editor.chain().focus().unsetColor().run(); setPopover(null) }} className="flex h-6 w-6 items-center justify-center border border-[#DCE4EA] text-[10px]"><X className="h-3 w-3" /></button>
            </div>
            <p className="mt-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8AA0B4]">Surlignage</p>
            <div className="flex gap-1.5">
              {HIGHLIGHTS.map((color) => (
                <button key={color} type="button" onClick={() => { editor.chain().focus().toggleHighlight({ color }).run(); setPopover(null) }} className="h-6 w-6 border border-[#E1E8ED]" style={{ backgroundColor: color }} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Éditeur canvas complet pour les témoignages : barre d'outils façon CMS,
 *  menu flottant, raccourcis, style de paragraphe, polices, couleurs,
 *  tableaux, images, vidéos, compteurs et aperçu avant publication. */
export default function StoryEditor({ story, onSaved, onCancel }: Props) {
  const { t } = useTranslation()
  const [titre, setTitre] = useState(story?.titre ?? '')
  const [resume, setResume] = useState(story?.resume ?? '')
  const [cover, setCover] = useState<string | null>(story?.couverture ?? null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [current, setCurrent] = useState<Story | null>(story ?? null)
  const [preview, setPreview] = useState(false)

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Underline,
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Highlight.configure({ multicolor: true }),
      TextStyle,
      Color,
      FontFamily,
      Placeholder.configure({ placeholder: t('stories.editorPlaceholder') || 'Racontez votre histoire. Une phrase suffit pour commencer…' }),
      Image.configure({ HTMLAttributes: { class: 'story-inline-image' } }),
      Table.configure({ resizable: true }),
      TableRow, TableHeader, TableCell,
      TaskList, TaskItem.configure({ nested: true }),
      Youtube.configure({ controls: true, nocookie: true }),
      CharacterCount, Typography,
    ],
    content: (story?.contenu as TiptapDoc) ?? EMPTY_DOC,
    editorProps: { attributes: { class: 'story-canvas focus:outline-none' } },
  })

  const ensureDraft = useCallback(async (): Promise<Story> => {
    if (current) return current
    const { data } = await api.post('/api/stories', {
      titre: titre.trim() || 'Mon témoignage',
      resume: resume.trim() || null,
      contenu: editor?.getJSON() ?? EMPTY_DOC,
      statut: 'BROUILLON',
    })
    const created = (data as { item: Story }).item
    setCurrent(created)
    return created
  }, [current, titre, resume, editor])

  const uploadCover = useCallback(async (file: File) => {
    setUploading(true)
    setError(null)
    try {
      const draft = await ensureDraft()
      const form = new FormData()
      form.append('image', file)
      const { data } = await api.post(`/api/stories/${draft.id}/cover`, form)
      setCover((data as { couverture: string }).couverture ?? null)
      setNotice(t('stories.coverSaved') || 'Couverture enregistrée.')
    } catch {
      setError(t('stories.error'))
    } finally {
      setUploading(false)
    }
  }, [ensureDraft, t])

  const save = useCallback(async (publish: boolean) => {
    if (!editor) return
    setError(null)
    setNotice(null)
    if (titre.trim().length < 4) {
      setError(t('stories.titleLabel'))
      return
    }
    setSaving(true)
    try {
      const draft = await ensureDraft()
      const { data } = await api.patch(`/api/stories/${draft.id}`, {
        titre: titre.trim(),
        resume: resume.trim() || null,
        contenu: editor.getJSON(),
        statut: publish ? 'PUBLIE' : 'BROUILLON',
      })
      const saved = (data as { item: Story }).item
      setCurrent(saved)
      setNotice(publish ? (t('stories.published') || 'Témoignage publié.') : (t('stories.saved') || 'Témoignage enregistré.'))
      onSaved?.(saved, publish)
    } catch {
      setError(t('stories.error'))
    } finally {
      setSaving(false)
    }
  }, [editor, titre, resume, ensureDraft, onSaved, t])

  const status = current?.statut === 'PUBLIE' ? 'PUBLIÉ' : 'BROUILLON'

  return (
    <div className="story-editor-shell">
      <div className="story-editor-head">
        <div>
          <p className="story-editor-kicker">{t('stories.eyebrow') || 'Vos histoires'}</p>
          <h2 className="story-editor-title">{current ? t('stories.editStory') : t('stories.newStory')}</h2>
          <p className="story-editor-sub">Écrivez avec vos mots. Chaque détail compte pour ceux qui liront votre histoire.</p>
        </div>
        <div className="story-editor-head-actions">
          <span className={`story-status ${status === 'PUBLIÉ' ? 'is-published' : ''}`}><span className="story-status-dot" /> {status}</span>
          {onCancel && <button type="button" onClick={onCancel} className="story-btn-ghost"><X className="h-4 w-4" /> Fermer</button>}
        </div>
      </div>

      <div className="story-editor-grid">
        <div className="story-editor-main">
          <div className="story-title-field">
            <textarea
              value={titre}
              onChange={(e) => setTitre(e.target.value)}
              placeholder={t('stories.titlePlaceholder') || 'Donnez un titre à votre histoire'}
              rows={2}
              maxLength={180}
              className="story-title-input"
            />
            <span className="story-counter">{titre.length}/180</span>
          </div>

          <div className="story-editor-card">
            {editor && <EditorToolbar editor={editor} onPreview={() => setPreview((p) => !p)} />}
            <div className="story-canvas-wrap">
              {preview ? (
                <div className="story-prose story-preview">
                  <h1>{titre || 'Votre titre'}</h1>
                  {resume && <p className="story-preview-lead">{resume}</p>}
                  <div className="story-prose" dangerouslySetInnerHTML={{ __html: editor?.getHTML() ?? '' }} />
                </div>
              ) : (
                <EditorContent editor={editor} />
              )}
            </div>
            <div className="story-editor-foot">
              <span>{editor?.storage.characterCount.characters() ?? 0} caractères · {editor?.storage.characterCount.words() ?? 0} mots</span>
              <span className="hidden sm:inline">Astuce : sélectionnez un texte pour le mettre en forme</span>
            </div>
          </div>
        </div>

        <aside className="story-editor-aside">
          <div className="story-editor-card story-aside-card">
            <h3 className="story-aside-title"><Palette className="h-4 w-4 text-[#3085A2]" /> Couverture</h3>
            <CoverDropzone value={cover} uploading={uploading} onFile={(f) => void uploadCover(f)} onRemove={() => setCover(null)} />
            <p className="story-aside-hint">Format paysage recommandé, 3 Mo maximum. La couverture apparaîtra en grand sur la page de lecture.</p>
          </div>

          <div className="story-editor-card story-aside-card">
            <h3 className="story-aside-title">Résumé</h3>
            <textarea
              value={resume}
              onChange={(e) => setResume(e.target.value)}
              placeholder={t('stories.summaryPlaceholder') || 'Deux phrases pour donner envie de lire'}
              rows={4}
              maxLength={320}
              className="story-summary-input"
            />
            <span className="story-counter">{resume.length}/320</span>
          </div>

          <div className="story-editor-card story-aside-card story-publish-card">
            <h3 className="story-aside-title">Publication</h3>
            {error && <p className="story-error"><X className="h-3.5 w-3.5" /> {error}</p>}
            {notice && <p className="story-notice"><Check className="h-3.5 w-3.5" /> {notice}</p>}
            <button type="button" disabled={saving} onClick={() => void save(false)} className="story-btn-outline">
              <Save className="h-4 w-4" /> {t('stories.saveDraft') || 'Enregistrer le brouillon'}
            </button>
            <button type="button" disabled={saving} onClick={() => void save(true)} className="story-btn-primary">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {t('stories.publish') || 'Publier le témoignage'}
            </button>
            {current?.statut === 'PUBLIE' && (
              <button type="button" disabled={saving} onClick={() => void save(false)} className="story-btn-danger">
                <Trash2 className="h-3.5 w-3.5" /> {t('stories.unpublish') || 'Retirer la publication'}
              </button>
            )}
            {editor && (
              <div className="story-bubble-wrap">
                <BubbleMenu editor={editor} className="story-bubble">
                  <Tool label="Gras" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="h-3.5 w-3.5" /></Tool>
                  <Tool label="Italique" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="h-3.5 w-3.5" /></Tool>
                  <Tool label="Souligné" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon className="h-3.5 w-3.5" /></Tool>
                  <Tool label="Surligner" active={editor.isActive('highlight')} onClick={() => editor.chain().focus().toggleHighlight().run()}><Highlighter className="h-3.5 w-3.5" /></Tool>
                  <Tool label="Code" active={editor.isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()}><Code2 className="h-3.5 w-3.5" /></Tool>
                </BubbleMenu>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
