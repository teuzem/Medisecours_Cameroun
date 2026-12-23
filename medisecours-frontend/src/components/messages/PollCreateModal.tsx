'use client'

/** Création d'un sondage partageable, fidèle à l'interface WhatsApp. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { GripVertical, Send, Smile, X } from 'lucide-react'
import EmojiPicker from './EmojiPicker'

type Option = { text: string; emoji?: string }

export default function PollCreateModal({ onCreate, onClose }: {
  onCreate: (question: string, options: string[], multiple: boolean) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState<Option[]>([{ text: '' }, { text: '' }])
  // WhatsApp : réponse unique par défaut, l’admin du groupe active le multiple.
  const [multiple, setMultiple] = useState(false)
  const [emojiFor, setEmojiFor] = useState<number | 'question' | null>(null)

  const valid = question.trim().length >= 3 && options.filter((o) => o.text.trim()).length >= 2
  const submit = () => {
    if (!valid) return
    const labels = options.filter((o) => o.text.trim()).map((o) => o.emoji ? `${o.emoji} ${o.text.trim()}` : o.text.trim())
    onCreate(question.trim(), labels, multiple)
  }
  const update = (i: number, text: string) => setOptions(options.map((o, j) => j === i ? { ...o, text } : o))
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= options.length) return
    const next = [...options]
    ;[next[i], next[j]] = [next[j], next[i]]
    setOptions(next)
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(11,20,26,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, width: 'min(520px,100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,.28)' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px', borderBottom: '1px solid #e9edef' }}>
          <button onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#54656f' }}><X size={22} /></button>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: '#111b21' }}>{t('messaging.createPoll', 'Créer un sondage')}</h3>
        </div>

        <div style={{ padding: '18px 24px', overflowY: 'auto', flex: 1 }}>
          <h4 style={{ margin: '0 0 6px', fontSize: 18, color: '#111b21' }}>{t('messaging.question', 'Question')}</h4>
          <div style={{ borderBottom: '1px solid #9aa5ab', paddingBottom: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <input autoFocus value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t('messaging.pollQuestion', 'Poser une question')}
                style={{ flex: 1, border: 'none', outline: 'none', fontSize: 16, color: '#111b21', padding: '8px 0' }} />
              <button onClick={() => setEmojiFor(emojiFor === 'question' ? null : 'question')} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><Smile size={20} color="#54656f" /></button>
            </div>
            {emojiFor === 'question' && <EmojiPicker placement="inline" onPick={(e) => setQuestion((q) => q + e)} onClose={() => setEmojiFor(null)} />}
          </div>

          <h4 style={{ margin: '26px 0 6px', fontSize: 18, color: '#111b21' }}>{t('messaging.options', 'Options')}</h4>
          <div style={{ maxHeight: 220, overflowY: 'auto', paddingRight: 6 }}>
            {options.map((opt, i) => (
              <div key={i} style={{ borderBottom: '1px solid #d9dee1', padding: '6px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button onClick={() => move(i, -1)} disabled={i === 0} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#8696a0', padding: 2 }}><GripVertical size={16} /></button>
                  <input value={opt.text} onChange={(e) => update(i, e.target.value)} placeholder={t('messaging.addText', 'Ajouter du texte')}
                    style={{ flex: 1, border: 'none', outline: 'none', fontSize: 15, color: '#111b21', padding: '8px 0' }} />
                  <button onClick={() => setEmojiFor(emojiFor === i ? null : i)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><Smile size={20} color="#54656f" /></button>
                  <button onClick={() => move(i, 1)} disabled={i === options.length - 1} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#8696a0', padding: 2 }}>≡</button>
                </div>
                {emojiFor === i && <EmojiPicker placement="inline" onPick={(e) => setOptions(options.map((o, j) => j === i ? { ...o, emoji: e } : o))} onClose={() => setEmojiFor(null)} />}
              </div>
            ))}
          </div>

          <button onClick={() => setOptions([...options, { text: '' }])} disabled={options.length >= 12}
            style={{ border: 'none', background: 'transparent', color: '#00a884', fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: '10px 0' }}>
            + {t('messaging.addOption', 'Ajouter une option')}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
            <span style={{ fontSize: 15, color: '#111b21' }}>{t('messaging.allowMultiple', 'Autoriser plusieurs réponses')}</span>
            <button onClick={() => setMultiple((v) => !v)} role="switch" aria-checked={multiple}
              style={{ width: 46, height: 26, borderRadius: 13, border: 'none', background: multiple ? '#00a884' : '#cfd4d6', position: 'relative', cursor: 'pointer' }}>
              <span style={{ position: 'absolute', top: 3, left: multiple ? 23 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 20px', borderTop: '1px solid #e9edef', background: '#f7f8fa' }}>
          <button onClick={() => void submit()} disabled={!valid}
            style={{ width: 54, height: 54, borderRadius: '50%', border: 'none', background: '#00a884', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: valid ? 1 : .5 }}>
            <Send size={24} />
          </button>
        </div>
      </div>
    </div>
  )
}
