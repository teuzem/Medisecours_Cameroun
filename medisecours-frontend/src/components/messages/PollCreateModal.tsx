'use client'

/** Création d'un sondage dans la conversation. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'

export default function PollCreateModal({ onCreate, onClose }: { onCreate: (question: string, options: string[]) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])

  const valid = question.trim().length >= 3 && options.filter((o) => o.trim()).length >= 2
  const submit = () => {
    if (!valid) return
    onCreate(question.trim(), options.map((o) => o.trim()).filter(Boolean))
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(11,20,26,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 14, padding: 18, width: 'min(440px,100%)', boxShadow: '0 20px 60px rgba(0,0,0,.25)' }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#0f2c52' }}>{t('messaging.newPoll', 'Nouveau sondage')}</h3>
        <input autoFocus value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t('messaging.pollQuestion', 'Posez une question')}
          style={{ width: '100%', padding: '9px 11px', border: '1px solid #e9edef', borderRadius: 8, fontSize: 14, outline: 'none' }} />
        <div style={{ marginTop: 10 }}>
          {options.map((opt, i) => (
            <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
              <input value={opt} onChange={(e) => setOptions(options.map((o, j) => j === i ? e.target.value : o))} placeholder={`${t('messaging.option', 'Option')} ${i + 1}`}
                style={{ flex: 1, padding: '8px 10px', border: '1px solid #e9edef', borderRadius: 8, fontSize: 13, outline: 'none' }} />
              {options.length > 2 && <button onClick={() => setOptions(options.filter((_, j) => j !== i))} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#8696a0' }}>✕</button>}
            </div>
          ))}
        </div>
        {options.length < 6 && <button onClick={() => setOptions([...options, ''])} style={{ border: 'none', background: 'transparent', color: '#00a884', fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: 4 }}>+ {t('messaging.addOption', 'Ajouter une option')}</button>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button onClick={onClose} style={{ border: '1px solid #e9edef', background: '#fff', borderRadius: 8, padding: '7px 14px', cursor: 'pointer' }}>{t('common.cancel', 'Annuler')}</button>
          <button disabled={!valid} onClick={submit} style={{ border: 'none', background: '#00a884', color: '#fff', borderRadius: 8, padding: '7px 14px', cursor: 'pointer', fontWeight: 600 }}>{t('messaging.send', 'Envoyer')}</button>
        </div>
      </div>
    </div>
  )
}
