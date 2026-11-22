'use client'

import { useCallback, useRef, useState } from 'react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react'
import { BubbleMenu, EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Placeholder from '@tiptap/extension-placeholder'
import Image from '@tiptap/extension-image'
import Table from '@tiptap/extension-table'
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

type Props = {
  story?: Story | null
  onSaved?: (story: Story, published: boolean) => void
  onCancel?: () => void
}

const COLORS = ['#1A3958', '#3085A2', '#E33745', '#2F8663', '#6B46C1', '#111827']

function ToolButton({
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
      className={`inline-flex h-8 min-w-8 items-center justify-center border px-1.5 text-[12px] transition disabled:opacity-40 ${
        active
          ? 'border-[#1A3958] bg-[#1A3958] text-white'
          : 'border-[#DCE4EA] bg-white text-[#35506B] hover:border-[#3085A2] hover:bg-[#F5FAFC]'
      }`}
    >
      {children}
    </button>
  )
}

function Toolbar({ editor, labels }: { editor: Editor; labels: Record<string, string> }) {
  const setLink = () => {
    const previous = editor.getAttributes('link').href as string | undefined
    const url = window.prompt(labels.link, previous ?? 'https://')
    if (url === null) return
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  }
  const setImage = () => {
    const url = window.prompt(labels.image, 'https://')
    if (url) editor.chain().focus().setImage({ src: url }).run()
  }
  const setYoutube = () => {
    const url = window.prompt('YouTube', 'https://www.youtube.com/watch?v=')
    if (url) editor.chain().focus().setYoutubeVideo({ src: url }).run()
  }

  return (
    <div className="story-editor-toolbar flex flex-wrap items-center gap-1 border-b border-[#DCE4EA] bg-[#F8FAFB] p-2">
      <ToolButton label={labels.bold} active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.italic} active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.underline} active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.strike} active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.highlight} active={editor.isActive('highlight')} onClick={() => editor.chain().focus().toggleHighlight().run()}><Highlighter className="h-3.5 w-3.5" /></ToolButton>
      <span className="mx-1 h-5 w-px bg-[#DCE4EA]" />
      <ToolButton label={labels.heading} active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.heading} active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.paragraph} active={editor.isActive('paragraph')} onClick={() => editor.chain().focus().setParagraph().run()}>¶</ToolButton>
      <span className="mx-1 h-5 w-px bg-[#DCE4EA]" />
      <ToolButton label={labels.bullet} active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}><List className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.ordered} active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.quote} active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.code} active={editor.isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()}><Code2 className="h-3.5 w-3.5" /></ToolButton>
      <span className="mx-1 h-5 w-px bg-[#DCE4EA]" />
      <ToolButton label={labels.link} active={editor.isActive('link')} onClick={setLink}><Link2 className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.image} onClick={setImage}><ImagePlus className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label="YouTube" onClick={setYoutube}>▶</ToolButton>
      <ToolButton label={labels.table} onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 className="h-3.5 w-3.5" /></ToolButton>
      <span className="mx-1 h-5 w-px bg-[#DCE4EA]" />
      <ToolButton label={labels.alignLeft} active={editor.isActive({ textAlign: 'left' })} onClick={() => editor.chain().focus().setTextAlign('left').run()}><AlignLeft className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.alignCenter} active={editor.isActive({ textAlign: 'center' })} onClick={() => editor.chain().focus().setTextAlign('center').run()}><AlignCenter className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.alignRight} active={editor.isActive({ textAlign: 'right' })} onClick={() => editor.chain().focus().setTextAlign('right').run()}><AlignRight className="h-3.5 w-3.5" /></ToolButton>
      <span className="mx-1 h-5 w-px bg-[#DCE4EA]" />
      {COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`Couleur ${color}`}
          onClick={() => editor.chain().focus().setColor(color).run()}
          className="h-6 w-6 border border-white shadow-sm"
          style={{ backgroundColor: color }}
        />
      ))}
      <ToolButton label={labels.clear} onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}>⌫</ToolButton>
      <span className="mx-1 h-5 w-px bg-[#DCE4EA]" />
      <ToolButton label={labels.undo} disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><Undo2 className="h-3.5 w-3.5" /></ToolButton>
      <ToolButton label={labels.redo} disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><Redo2 className="h-3.5 w-3.5" /></ToolButton>
    </div>
  )
}

/** Éditeur canvas Tiptap (moteur ProseMirror), inspiré des éditeurs CMS :
 *  barre d'outils complète, menu flottant au survol, blocs riches, couleurs,
 *  tableaux, images, vidéos, listes de tâches et compteur de caractères. */
export default function StoryEditor({ story, onSaved, onCancel }: Props) {
  const { t } = useTranslation()
  const l = t('stories.editor', { returnObjects: true }) as Record<string, string>
  const [titre, setTitre] = useState(story?.titre ?? '')
  const [resume, setResume] = useState(story?.resume ?? '')
  const [cover, setCover] = useState<string | null>(story?.couverture ?? null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [current, setCurrent] = useState<Story | null>(story ?? null)
  const fileRef = useRef<HTMLInputElement>(null)

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] } }),
      Underline,
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Highlight.configure({ multicolor: false }),
      TextStyle,
      Color,
      Placeholder.configure({ placeholder: l.placeholder ?? 'Racontez votre histoire…' }),
      Image.configure({ HTMLAttributes: { class: 'story-editor-image' } }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Youtube.configure({ controls: true, nocookie: true }),
      CharacterCount,
      Typography,
    ],
    content: (story?.contenu as TiptapDoc) ?? EMPTY_DOC,
    editorProps: {
      attributes: { class: 'story-editor-content story-prose focus:outline-none' },
    },
  })

  const ensureDraft = useCallback(async (): Promise<Story> => {
    if (current) return current
    const title = titre.trim() || 'Mon témoignage'
    const { data } = await api.post('/api/stories', {
      titre: title,
      resume: resume.trim() || null,
      contenu: editor?.getJSON() ?? EMPTY_DOC,
      statut: 'BROUILLON',
    })
    const created = (data as { item: Story }).item
    setCurrent(created)
    return created
  }, [current, titre, resume, editor])

  const uploadCover = useCallback(async (file: File) => {
    setError(null)
    setSaving(true)
    try {
      const draft = await ensureDraft()
      const form = new FormData()
      form.append('image', file)
      const { data } = await api.post(`/api/stories/${draft.id}/cover`, form)
      setCover((data as { couverture: string }).couverture ?? null)
    } catch {
      setError(t('stories.error'))
    } finally {
      setSaving(false)
    }
  }, [ensureDraft, t])

  const save = useCallback(async (publish: boolean) => {
    if (!editor) return
    setError(null)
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
      onSaved?.(saved, publish)
    } catch {
      setError(t('stories.error'))
    } finally {
      setSaving(false)
    }
  }, [editor, titre, resume, ensureDraft, onSaved, t])

  return (
    <div className="story-editor border border-[#DCE4EA] bg-white">
      <div className="grid gap-4 border-b border-[#DCE4EA] p-4 md:grid-cols-[1.4fr_1fr]">
        <label className="block">
          <span className="text-[12px] font-bold text-[#102237]">{t('stories.titleLabel')}</span>
          <input
            value={titre}
            onChange={(e) => setTitre(e.target.value)}
            placeholder={t('stories.titlePlaceholder')}
            maxLength={180}
            className="mt-1 w-full border border-[#DCE4EA] px-3 py-2 text-[14px] outline-none focus:border-[#3085A2]"
          />
        </label>
        <label className="block">
          <span className="text-[12px] font-bold text-[#102237]">{t('stories.summaryLabel')}</span>
          <input
            value={resume}
            onChange={(e) => setResume(e.target.value)}
            placeholder={t('stories.summaryPlaceholder')}
            maxLength={320}
            className="mt-1 w-full border border-[#DCE4EA] px-3 py-2 text-[14px] outline-none focus:border-[#3085A2]"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-b border-[#DCE4EA] p-4">
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void uploadCover(file)
          }}
        />
        <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 border border-[#DCE4EA] px-3 py-2 text-[12px] font-semibold text-[#1A3958] hover:border-[#3085A2]">
          <ImagePlus className="h-4 w-4" /> {t('stories.coverLabel')}
        </button>
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" className="h-14 w-24 border border-[#DCE4EA] object-cover" />
        )}
        <span className="text-[11px] text-[#8AA0B4]">{t('stories.coverHint')}</span>
        {editor && <span className="ml-auto text-[11px] text-[#8AA0B4]">{editor.storage.characterCount.characters()} caractères</span>}
      </div>

      {editor && (
        <>
          <Toolbar editor={editor} labels={l} />
          <BubbleMenu editor={editor} tippyOptions={{ duration: 120 }} className="flex items-center gap-1 border border-[#DCE4EA] bg-white p-1 shadow-lg">
            <ToolButton label={l.bold} active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="h-3.5 w-3.5" /></ToolButton>
            <ToolButton label={l.italic} active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="h-3.5 w-3.5" /></ToolButton>
            <ToolButton label={l.underline} active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon className="h-3.5 w-3.5" /></ToolButton>
            <ToolButton label={l.highlight} active={editor.isActive('highlight')} onClick={() => editor.chain().focus().toggleHighlight().run()}><Highlighter className="h-3.5 w-3.5" /></ToolButton>
          </BubbleMenu>
        </>
      )}

      <div className="min-h-[360px] px-4 py-5 sm:px-8">
        <EditorContent editor={editor} />
      </div>

      {error && <p className="border-t border-[#F2C7C7] bg-[#FFF5F5] px-4 py-2 text-[12px] text-[#B3261E]">{error}</p>}

      <div className="flex flex-wrap items-center gap-2 border-t border-[#DCE4EA] bg-[#F8FAFB] p-4">
        <button type="button" disabled={saving || !editor} onClick={() => void save(false)} className="inline-flex items-center gap-2 border border-[#DCE4EA] px-4 py-2 text-[13px] font-semibold text-[#1A3958] disabled:opacity-50">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} {t('stories.saveDraft')}
        </button>
        <button type="button" disabled={saving || !editor} onClick={() => void save(true)} className="inline-flex items-center gap-2 bg-[#1A3958] px-4 py-2 text-[13px] font-bold text-white disabled:opacity-50">
          {t('stories.publish')}
        </button>
        {current?.statut === 'PUBLIE' && (
          <button type="button" disabled={saving} onClick={() => void save(false)} className="px-3 py-2 text-[12px] font-semibold text-[#B3261E]">
            {t('stories.unpublish')}
          </button>
        )}
        {onCancel && (
          <button type="button" onClick={onCancel} className="ml-auto px-3 py-2 text-[12px] font-semibold text-[#6B8199]">
            {t('stories.deleteStory') === 'Supprimer' ? 'Annuler' : 'Cancel'}
          </button>
        )}
      </div>
    </div>
  )
}
