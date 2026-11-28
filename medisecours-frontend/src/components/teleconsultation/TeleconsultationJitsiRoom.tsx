'use client'

/** Salle Jitsi d'une téléconsultation, avec transcription gratuite via Web Speech API. */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Mic, MicOff } from 'lucide-react'
import CallModal from '@/components/messages/CallModal'
import { useAuth } from '@/hooks/useAuth'

type Segment = { texte: string; locuteur: string; offsetMs: number }
type SpeechResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> }

export default function TeleconsultationJitsiRoom({ room, bookingId, onEnded }: {
  room: string
  bookingId: number
  onEnded: () => void
}) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const started = useRef(Date.now())
  const [listening, setListening] = useState(false)
  const [segments, setSegments] = useState<Segment[]>([])
  const [notes, setNotes] = useState('')
  const [supported, setSupported] = useState(true)
  const recognitionRef = useRef<{ start: () => void; stop: () => void } | null>(null)
  const pending = useRef<Segment[]>([])

  const sendSegments = useCallback(async (batch: Segment[]) => {
    if (batch.length === 0) return
    try {
      const response = await fetch(`/api/teleconsultation/reservations/${bookingId}/transcription`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ segments: batch }),
      })
      if (response.ok) {
        const data = await response.json()
        if (typeof data.notesAuto === 'string') setNotes(data.notesAuto)
      }
    } catch { /* la consultation reste utilisable sans transcription */ }
  }, [bookingId])

  useEffect(() => {
    type Recognition = {
      lang: string
      continuous: boolean
      interimResults: boolean
      onresult: (event: SpeechResult) => void
      onerror: () => void
      start: () => void
      stop: () => void
    }
    const Provider = (window as unknown as {
      SpeechRecognition?: new () => Recognition
      webkitSpeechRecognition?: new () => Recognition
    }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition
    if (!Provider) { setSupported(false); return }
    const recognition = new Provider()
    recognition.lang = 'fr-CM'
    recognition.continuous = true
    recognition.interimResults = false
    recognition.onresult = (event) => {
      const fresh: Segment[] = []
      for (let i = 0; i < event.results.length; i += 1) {
        const texte = event.results[i][0]?.transcript?.trim()
        if (texte) fresh.push({ texte, locuteur: user?.prenom ?? 'Participant', offsetMs: Date.now() - started.current })
      }
      if (fresh.length === 0) return
      setSegments((prev) => [...prev, ...fresh].slice(-200))
      pending.current.push(...fresh)
      if (pending.current.length >= 5) {
        const batch = pending.current.splice(0)
        void sendSegments(batch)
      }
    }
    recognition.onerror = () => setListening(false)
    recognitionRef.current = recognition
    return () => { try { recognition.stop() } catch { /* déjà arrêté */ } }
  }, [sendSegments, user?.prenom])

  const finish = () => {
    recognitionRef.current?.stop()
    if (pending.current.length > 0) void sendSegments(pending.current.splice(0))
    onEnded()
  }

  return (
    <div className="space-y-3">
      <CallModal
        roomName={room}
        displayName={`${user?.prenom ?? ''} ${user?.nom ?? ''}`.trim() || 'Patient'}
        email={user?.email}
        kind="VIDEO"
        onEnded={finish}
      />
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('teleconsultation.transcript.title')}</h3>
          {supported && (
            <button type="button" onClick={() => {
              if (listening) { recognitionRef.current?.stop(); setListening(false) }
              else { recognitionRef.current?.start(); setListening(true) }
            }}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {listening ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
              {listening ? 'Stop' : t('teleconsultation.transcript.live')}
            </button>
          )}
        </div>
        <div className="mt-3 max-h-40 space-y-1 overflow-y-auto text-xs text-slate-600 dark:text-slate-300">
          {segments.length === 0 ? <p className="text-slate-400">{t('teleconsultation.transcript.empty')}</p> : segments.map((s, i) => (
            <p key={i}><strong>{s.locuteur} :</strong> {s.texte}</p>
          ))}
        </div>
        {notes && (
          <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
            <strong>{t('teleconsultation.transcript.notes')}</strong>
            <pre className="mt-1 whitespace-pre-wrap font-sans">{notes}</pre>
          </div>
        )}
        {!supported && <p className="mt-2 text-xs text-slate-400">Web Speech API indisponible sur ce navigateur.</p>}
        {listening && <Loader2 className="mt-2 h-3 w-3 animate-spin text-emerald-600" />}
      </div>
    </div>
  )
}
