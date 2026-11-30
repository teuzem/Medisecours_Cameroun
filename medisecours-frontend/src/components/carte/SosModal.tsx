'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CircleSlash,
  Clock,
  Loader2,
  LocateFixed,
  Navigation,
  Phone,
  RotateCcw,
  Send,
  BadgeCheck,
  Siren,
  Square,
  Stethoscope,
  Upload,
  Video,
  VideoOff,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../ui/Toast'
import type { Position } from '../../hooks/useWayfinding'
import { formatDistanceKm, type SosResult, type SosProche } from '../../lib/carte'

interface SosModalProps {
  open: boolean
  onClose: () => void
  position: Position | null
  onLocate: () => void
  etablissementId?: number | null
  etablissementNom?: string | null
}

type CameraState = 'idle' | 'live' | 'captured' | 'denied' | 'unsupported'

interface SuiviSos {
  id: number
  statut: string
  sireneActive: boolean
  etablissement: { id: number; nom: string; telephone?: string | null } | null
  prisEnChargePar: string | null
  verifieAt: string | null
  departAt?: string | null
  arriveeAt?: string | null
  patientEmbarqueAt?: string | null
  remiseAmbulanceAt?: string | null
  admissionAt?: string | null
  resoluAt: string | null
  createdAt: string
  triageNiveau?: string
  preuveQualite?: string | null
  besoinEquipeSpecialisee?: boolean
  specialiteRequise?: string | null
  deterioration?: { note?: string } | null
}

const STATUTS_TERMINAUX = ['TRAITEE', 'FRAUDULEUSE', 'CLOTUREE']

/**
 * Compression vidéo automatique (ré-encodage 480p / 400 kb/s via canvas) :
 * au lieu de rejeter une preuve trop lourde, on la réduit pour qu'elle
 * passe sous le plafond d'envoi. Tout échec retombe sur le blob d'origine
 * (jamais de blocage, jamais de crash - Safari partiel inclus).
 */
async function compressVideoBlob(source: Blob): Promise<Blob> {
  try {
    if (typeof document === 'undefined') return source
    const url = URL.createObjectURL(source)
    try {
      const video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.preload = 'auto'
      video.src = url
      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve()
        video.onerror = () => reject(new Error('metadata'))
      })
      const srcW = video.videoWidth || 640
      const srcH = video.videoHeight || 360
      const targetW = Math.min(640, srcW)
      const targetH = Math.max(2, Math.round(((srcH * targetW) / srcW / 2)) * 2)
      const canvas = document.createElement('canvas')
      canvas.width = targetW
      canvas.height = targetH
      const ctx = canvas.getContext('2d')
      const capture = (canvas as unknown as { captureStream?: (fps?: number) => MediaStream }).captureStream
      const stream = ctx && typeof capture === 'function' ? capture.call(canvas, 24) : null
      if (!stream) return source
      let recorder: MediaRecorder
      try {
        recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 600_000 })
      } catch {
        recorder = new MediaRecorder(stream)
      }
      const morceaux: Blob[] = []
      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) morceaux.push(event.data)
      }
      const termine = new Promise<Blob>((resolveTermine) => {
        recorder.onstop = () => resolveTermine(morceaux.length ? new Blob(morceaux, { type: recorder.mimeType || 'video/webm' }) : source)
      })
      await video.play().catch(() => undefined)
      let actif = true
      const dessiner = () => {
        if (!actif) return
        try {
          ctx.drawImage(video, 0, 0, targetW, targetH)
        } catch { /* image pas prête */ }
        requestAnimationFrame(dessiner)
      }
      dessiner()
      try {
        recorder.start(500)
      } catch { /* ignore */ }
      const dureeMs = Math.min(25000, ((video.duration && Number.isFinite(video.duration) ? video.duration : 20) + 1.5) * 1000)
      await new Promise<void>((resolveAttente) => {
        const aLaFin = () => {
          video.removeEventListener('ended', aLaFin)
          resolveAttente()
        }
        video.addEventListener('ended', aLaFin)
        window.setTimeout(() => {
          video.removeEventListener('ended', aLaFin)
          resolveAttente()
        }, dureeMs)
      })
      actif = false
      try {
        video.pause()
      } catch { /* ignore */ }
      try {
        if (recorder.state !== 'inactive') recorder.stop()
      } catch { /* ignore */ }
      return await termine
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    return source
  }
}

export default function SosModal({ open, onClose, position, onLocate, etablissementId, etablissementNom }: SosModalProps) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const toast = useToast()
  const [telephone, setTelephone] = useState('')
  const [description, setDescription] = useState('')
  // Triage : âge du patient + grossesse déclarée (priorité <6 ans, ≥65 ans,
  // femmes enceintes). Optionnels : le manager confirme la gravité.
  const [agePatient, setAgePatient] = useState('')
  const [enceinte, setEnceinte] = useState(false)
  // Urgence vitale déclarée : triage immédiat en URGENTE (médecins).
  const [urgenceVitale, setUrgenceVitale] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Preuve caméra (photo ou vidéo)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const cameraAttemptedRef = useRef(false)
  const [cameraState, setCameraState] = useState<CameraState>('idle')
  const [preuve, setPreuve] = useState<string | null>(null)
  const [sansCamera, setSansCamera] = useState(false)
  // Studio vidéo : enregistrement live court (validation immédiate).
  const [preuveMode, setPreuveMode] = useState<'photo' | 'video'>('video')
  const [recording, setRecording] = useState(false)
  const [recordSecs, setRecordSecs] = useState(0)
  const [compressing, setCompressing] = useState(false)
  const [videoMeta, setVideoMeta] = useState<{ secs: number; mo: string } | null>(null)
  // URL objet du blob vidéo pour la prévisualisation : les data-URL vidéo
  // ne sont pas lisibles partout (iOS), le blob, si. La dataURL reste
  // utilisée pour l'envoi JSON.
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const previewUrlRef = useRef<string | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const recordSecsRef = useRef(0)
  const discardRecordingRef = useRef(false)
  const autoVideoRef = useRef(false)

  const MAX_VIDEO_SECS = 20
  const MAX_VIDEO_BLOB_OCTETS = 7_000_000
  // Plafond d'import : 20 Mo, identique à la validation serveur.
  const MAX_IMPORT_OCTETS = 20 * 1024 * 1024
  const mediaRecorderSupported = typeof MediaRecorder !== 'undefined'
  const preuveIsVideo = preuve?.startsWith('data:video/') ?? false

  // Suivi temps réel
  const [sos, setSos] = useState<{ id: number; token: string } | null>(null)
  const [suivi, setSuivi] = useState<SuiviSos | null>(null)
  const [result, setResult] = useState<SosResult | null>(null)

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop()
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])

  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('unsupported')
      return
    }
    // Chaîne de contraintes : caméra arrière HD (scène de l'incident bien
    // visible) puis n'importe quelle caméra (desktop/laptop sans arrière).
    // 1280×720 : netteté suffisante sur téléphone comme sur grand écran,
    // tout en restant sous la limite preuve du backend (1,5 Mo).
    const attempts: MediaStreamConstraints[] = [
      { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: true, audio: false },
    ]
    for (const constraints of attempts) {
      try {
        const stream = await Promise.race([
          navigator.mediaDevices.getUserMedia(constraints),
          new Promise<never>((_, reject) => {
            window.setTimeout(() => reject(new DOMException('Camera timeout', 'AbortError')), 12000)
          }),
        ])
        streamRef.current = stream
        setCameraState('live')
        return
      } catch (error) {
        const name = error instanceof DOMException ? error.name : ''
        // Refus explicite : inutile de retenter d'autres capteurs.
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          setCameraState('denied')
          return
        }
        // Pas de caméra / contrainte impossible : essayer la suivante.
      }
    }
    setCameraState('unsupported')
  }, [])

  /** Démarre l'enregistrement vidéo live (MP4 iOS, WebM sinon), ~600 kb/s. */
  const startRecording = useCallback(() => {
    const stream = streamRef.current
    if (!stream || recorderRef.current || typeof MediaRecorder === 'undefined') return
    const candidats = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm']
    let mime: string | undefined
    try {
      const verifie = (MediaRecorder as unknown as { isTypeSupported?: (t: string) => boolean }).isTypeSupported
      if (typeof verifie === 'function') {
        for (const candidat of candidats) {
          try {
            if (verifie.call(MediaRecorder, candidat)) { mime = candidat; break }
          } catch { /* suivant */ }
        }
      }
    } catch { /* défaut navigateur */ }
    let recorder: MediaRecorder
    try {
      recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 800_000 })
        : new MediaRecorder(stream)
    } catch {
      try {
        recorder = new MediaRecorder(stream)
      } catch {
        return
      }
    }
    chunksRef.current = []
    discardRecordingRef.current = false
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data)
    }
    recorder.onstop = () => {
      const morceaux = chunksRef.current
      chunksRef.current = []
      setRecording(false)
      if (discardRecordingRef.current) {
        discardRecordingRef.current = false
        return
      }
      const type = recorder.mimeType || 'video/webm'
      const blob = new Blob(morceaux, { type })
      if (blob.size === 0) {
        recordSecsRef.current = 0
        setRecordSecs(0)
        return
      }
      const duree = recordSecsRef.current
      const finaliser = (final: Blob) => {
        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current)
          previewUrlRef.current = null
        }
        const url = URL.createObjectURL(final)
        previewUrlRef.current = url
        setPreviewUrl(url)
        const lecteur = new FileReader()
        lecteur.onload = () => {
          if (typeof lecteur.result === 'string') {
            setPreuve(lecteur.result)
            setVideoMeta({ secs: duree, mo: (final.size / 1048576).toFixed(1) })
          }
          recordSecsRef.current = 0
          setRecordSecs(0)
          setCompressing(false)
        }
        lecteur.readAsDataURL(final)
      }
      // Sous le plafond : envoi direct. Au-delà : compression automatique
      // au lieu d'un rejet frustrant (base64 ≈ taille × 4/3, plafond 10 Mo).
      if (Math.ceil((blob.size * 4) / 3) <= 9_000_000) {
        finaliser(blob)
        return
      }
      setCompressing(true)
      void compressVideoBlob(blob).then((compresse) => {
        if (Math.ceil((compresse.size * 4) / 3) > 9_600_000) {
          setCompressing(false)
          recordSecsRef.current = 0
          setRecordSecs(0)
          toast.error(t('visitor.carte.sos.cameraVideoTooLarge'))
          return
        }
        finaliser(compresse)
      })
    }
    try {
      recorderRef.current = recorder
      recorder.start(500)
      recordSecsRef.current = 0
      setRecordSecs(0)
      setRecording(true)
    } catch {
      recorderRef.current = null
    }
  }, [t, toast])

  const stopRecording = useCallback((abandonner = false) => {
    const recorder = recorderRef.current
    recorderRef.current = null
    setRecording(false)
    if (abandonner) discardRecordingRef.current = true
    try {
      if (recorder && recorder.state !== 'inactive') recorder.stop()
    } catch { /* déjà arrêté */ }
  }, [])

  const retryCamera = useCallback(() => {
    stopRecording(true)
    stopStream()
    setCameraState('idle')
    cameraAttemptedRef.current = true
    void startCamera()
  }, [startCamera, stopRecording, stopStream])

  /**
   * Repli « caméra refusée / indisponible » : le demandeur importe une image
   * ou une vidéo déjà présente sur son appareil (< 20 Mo). Le fichier est
   * validé puis converti en data-URL - le format exact de la capture, donc
   * le même chemin d'envoi côté API.
   */
  const importerPreuve = useCallback(async (fichier: File | undefined | null) => {
    if (!fichier) return
    if (fichier.size > MAX_IMPORT_OCTETS) {
      toast.error(t('visitor.carte.sos.importTooLarge'))
      return
    }
    const type = fichier.type || ''
    const estImage = type.startsWith('image/')
    const estVideo = type.startsWith('video/')
    if (!estImage && !estVideo) {
      toast.error(t('visitor.carte.sos.importWrongFormat'))
      return
    }
    if (estVideo && !/^video\/(mp4|webm|quicktime|x-m4v)$/.test(type)) {
      toast.error(t('visitor.carte.sos.importVideoFormat'))
      return
    }
    const dataUrl = await new Promise<string>((resolve) => {
      const lecteur = new FileReader()
      lecteur.onload = () => resolve(String(lecteur.result ?? ''))
      lecteur.onerror = () => resolve('')
      lecteur.readAsDataURL(fichier)
    })

    if (!dataUrl) {
      toast.error(t('visitor.carte.sos.importFailed'))
      return
    }

    stopRecording(true)
    stopStream()
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreviewUrl(null)
    setPreuve(dataUrl)
    // Une preuve importée vaut preuve : on ne force plus « sans caméra ».
    setSansCamera(false)
    setCameraState('captured')
    setPreuveMode(estVideo ? 'video' : 'photo')
    setVideoMeta(null)
    if (estVideo) {
      const blob = await fetch(dataUrl).then((r) => r.blob()).catch(() => null)
      if (blob) {
        const url = URL.createObjectURL(blob)
        previewUrlRef.current = url
        setPreviewUrl(url)
      }
    }
  }, [MAX_IMPORT_OCTETS, stopRecording, stopStream, t, toast])

  const reset = useCallback(() => {
    stopRecording(true)
    stopStream()
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreviewUrl(null)
    setPreuve(null)
    setVideoMeta(null)
    setCompressing(false)
    setSansCamera(false)
    setCameraState('idle')
    setPreuveMode('photo')
    recordSecsRef.current = 0
    setRecordSecs(0)
    autoVideoRef.current = false
    discardRecordingRef.current = false
    setSos(null)
    setSuivi(null)
    setError(null)
    setSending(false)
    setDescription('')
    setAgePatient('')
    setEnceinte(false)
    setUrgenceVitale(false)
    cameraAttemptedRef.current = false
  }, [stopRecording, stopStream])

  const handleClose = useCallback(() => {
    reset()
    onClose()
  }, [onClose, reset])

  // Auto-démarrage de la caméra à l'ouverture du formulaire.
  useEffect(() => {
    if (!open) {
      cameraAttemptedRef.current = false
      return
    }
    if (cameraAttemptedRef.current || preuve || sansCamera) return
    cameraAttemptedRef.current = true
    void startCamera()
  }, [open, preuve, sansCamera, startCamera])

  // Rattachement du flux vidéo au <video> une fois « live ».
  useEffect(() => {
    if (cameraState === 'live' && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      void videoRef.current.play().catch(() => undefined)
    }
  }, [cameraState])

  // Lancement automatique de l'enregistrement dès le live (mode vidéo) :
  // la preuve animée part avec l'alerte, sans geste supplémentaire.
  useEffect(() => {
    if (preuveMode !== 'video' || cameraState !== 'live' || preuve || sansCamera) return
    if (recording || recorderRef.current || !autoVideoRef.current) return
    autoVideoRef.current = false
    startRecording()
  }, [preuveMode, cameraState, preuve, sansCamera, recording, startRecording])

  // Chronomètre d'enregistrement + arrêt automatique à la durée maximale
  // (preuve courte validable). L'arrêt a lieu dans le callback d'intervalle,
  // jamais dans le corps de l'effet (set-state-in-effect).
  useEffect(() => {
    if (!recording) return
    const id = window.setInterval(() => {
      recordSecsRef.current += 1
      setRecordSecs(recordSecsRef.current)
      if (recordSecsRef.current >= MAX_VIDEO_SECS) {
        window.clearInterval(id)
        stopRecording()
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [recording, stopRecording])

  // Nettoyage à la fermeture / démontage.
  useEffect(() => {
    if (!open) stopStream()
    return () => stopStream()
  }, [open, stopStream])

  const capturePhoto = () => {
    const video = videoRef.current
    if (!video || video.videoWidth === 0) return
    // Preuve HD : grand côté plafonné à 1280 px (lisible sur tout écran),
    // qualité 0.78 - reste sous la limite backend de 1,5 Mo.
    const scale = Math.min(1, 1280 / video.videoWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    setPreuve(canvas.toDataURL('image/jpeg', 0.78))
    setCameraState('captured')
    stopStream()
  }

  const retakePhoto = () => {
    stopRecording(true)
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreviewUrl(null)
    setPreuve(null)
    setVideoMeta(null)
    setCompressing(false)
    recordSecsRef.current = 0
    setRecordSecs(0)
    setCameraState('idle')
    cameraAttemptedRef.current = false
    autoVideoRef.current = preuveMode === 'video'
    void startCamera()
  }

  const cameraBloquee = cameraState === 'denied' || cameraState === 'unsupported'
  const preuveOk = Boolean(preuve) || sansCamera || cameraBloquee

  // Envoi
  const handleSend = async () => {
    if (!position || !preuveOk) return
    setSending(true)
    setError(null)
    try {
      const { data } = await api.post('/api/demande_sos', {
        latitude: position.lat,
        longitude: position.lng,
        nom: user ? `${user.prenom ?? ''} ${user.nom ?? ''}`.trim() || null : null,
        telephone: telephone.trim() || null,
        description: description.trim() || null,
        agePatient: agePatient.trim() === '' ? undefined : Math.max(0, Math.min(120, Number(agePatient))),
        enceinte: enceinte || undefined,
        urgenceVitale: urgenceVitale || undefined,
        etablissementId: etablissementId ?? undefined,
        preuvePhoto: preuve ?? undefined,
        preuveDureeSec: preuveIsVideo && videoMeta ? videoMeta.secs : undefined,
        preuveIndisponible: preuve ? undefined : true,
      })
      const brut = data as SosResult & { suiviToken?: string }
      // Preuve envoyée : couper la caméra (vie privée, batterie).
      stopStream()
      if (brut?.id && brut?.suiviToken) {
        setSos({ id: brut.id, token: brut.suiviToken })
      } else {
        setResult(brut)
      }
    } catch {
      setError(t('visitor.carte.sos.sendError'))
    } finally {
      setSending(false)
    }
  }

  // Suivi : sondage léger tant que l'alerte est active
  const terminal = suivi != null && STATUTS_TERMINAUX.includes(suivi.statut)
  useEffect(() => {
    if (!sos || terminal) return
    let annule = false
    const sonder = async () => {
      try {
        const { data } = await api.get(`/api/sos/${sos.id}/suivi`, { params: { token: sos.token } })
        if (!annule && data?.sos) setSuivi(data.sos as SuiviSos)
      } catch {
        // réseau indisponible : on retentera au prochain tour
      }
    }
    void sonder()
    const iv = setInterval(() => void sonder(), 4000)
    return () => {
      annule = true
      clearInterval(iv)
    }
  }, [sos, terminal])

  if (!open) return null

  const afficherSuivi = sos != null
  const statut = suivi?.statut ?? 'EN_COURS'

  const etapes = [
    { cle: 'tlEnvoyee', fait: true, icone: Send },
    {
      cle: 'tlVerification',
      fait: statut !== 'EN_COURS',
      icone: BadgeCheck,
      encours: statut === 'EN_COURS',
    },
    {
      cle: 'tlConfirmee',
      fait: ['VERIFIEE', 'EN_PRISE_EN_CHARGE', 'TRAITEE'].includes(statut),
      icone: Siren,
      encours: false,
      ignore: ['FRAUDULEUSE', 'CLOTUREE'].includes(statut),
    },
    {
      cle: 'tlPrise',
      fait: ['EN_PRISE_EN_CHARGE', 'TRAITEE'].includes(statut),
      icone: Stethoscope,
      encours: statut === 'EN_PRISE_EN_CHARGE',
      ignore: ['FRAUDULEUSE', 'CLOTUREE', 'VERIFIEE'].includes(statut),
    },
    ...([
      ['etapeDepart', suivi?.departAt],
      ['etapeSurPlace', suivi?.arriveeAt],
      ['etapeTransport', suivi?.patientEmbarqueAt ?? suivi?.remiseAmbulanceAt],
    ] as const).filter(([, date]) => Boolean(date)).map(([cle], index) => ({
      cle,
      fait: true,
      icone: Navigation,
      variante: 'neutre' as const,
      encours: false,
      ignore: false,
      index,
    })),
    {
      cle: 'tlTerminee',
      fait: statut === 'TRAITEE' || Boolean(suivi?.admissionAt),
      icone: CheckCircle2,
      encours: false,
      variante: statut === 'FRAUDULEUSE' ? 'erreur' : statut === 'CLOTUREE' ? 'neutre' : undefined,
      ignore: !STATUTS_TERMINAUX.includes(statut) && statut !== 'TRAITEE',
    },
  ]

  return (
    <div
      className="fixed inset-0 z-[1500] flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label={t('visitor.carte.sos.title')}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white dark:bg-slate-900 sm:rounded-3xl">
        {/* En-tête */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600 text-white">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {t('visitor.carte.sos.eyebrow')}
              </p>
              <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {t('visitor.carte.sos.title')}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t('visitor.carte.sos.close')}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {/* Résultat (sans suivi jeton - repli) */}
          {result ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/10">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="font-semibold text-slate-950 dark:text-white">{t('visitor.carte.sos.successTitle')}</p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{t('visitor.carte.sos.successDesc')}</p>
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t('visitor.carte.sos.nearestTitle')}
                </h3>
                <div className="space-y-2">
                  {(result.proches ?? []).map((proche: SosProche) => (
                    <div
                      key={proche.id}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-800"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{proche.nom}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {proche.distance != null && `${formatDistanceKm(proche.distance)} · `}
                          {proche.ville || proche.adresse}
                        </p>
                      </div>
                      {proche.telephone && (
                        <a
                          href={`tel:${proche.telephone}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-600 text-white transition hover:bg-red-700"
                          aria-label={t('visitor.carte.sos.callTitle')}
                          title={t('visitor.carte.sos.callTitle')}
                        >
                          <Phone className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-500 dark:text-slate-400">
                  {t('visitor.carte.sos.callNumber')}
                </p>
              </div>
              <button
                type="button"
                onClick={reset}
                className="w-full rounded-xl bg-red-600 py-3 text-sm font-semibold text-white transition hover:bg-red-700"
              >
                {t('visitor.carte.sos.newAlerte')}
              </button>
            </div>
          ) : afficherSuivi ? (
            /* Suivi temps réel */
            <div className="space-y-4">
              <div
                className={`flex items-start gap-3 rounded-2xl border p-4 ${
                  statut === 'TRAITEE'
                    ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/25 dark:bg-emerald-500/10'
                    : statut === 'FRAUDULEUSE'
                      ? 'border-amber-200 bg-amber-50 dark:border-amber-500/25 dark:bg-amber-500/10'
                      : 'border-red-200 bg-red-50 dark:border-red-500/25 dark:bg-red-500/10'
                }`}
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white ${
                    statut === 'TRAITEE' ? 'bg-emerald-600' : statut === 'FRAUDULEUSE' ? 'bg-amber-500' : 'bg-red-600'
                  }`}
                >
                  {statut === 'TRAITEE' ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : statut === 'FRAUDULEUSE' ? (
                    <CircleSlash className="h-5 w-5" />
                  ) : (
                    <Siren className="h-5 w-5 animate-pulse" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                    {t('visitor.carte.sos.suiviTitle')}
                  </p>
                  <p className="font-semibold text-slate-950 dark:text-white">
                    {statut === 'EN_COURS' && t('visitor.carte.sos.suiviWait')}
                    {statut === 'VERIFIEE' && t('visitor.carte.sos.suiviConfirmed')}
                    {statut === 'EN_PRISE_EN_CHARGE' && t('visitor.carte.sos.suiviInProgress')}
                    {statut === 'TRAITEE' && t('visitor.carte.sos.suiviDone')}
                    {statut === 'FRAUDULEUSE' && t('visitor.carte.sos.suiviFake')}
                    {statut === 'CLOTUREE' && t('visitor.carte.sos.suiviClosed')}
                  </p>
                  {suivi?.prisEnChargePar && (
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {t('visitor.carte.sos.suiviResponder', { nom: suivi.prisEnChargePar })}
                    </p>
                  )}
                  {suivi?.triageNiveau && suivi.triageNiveau !== 'A_EVALUER' ? (
                    <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                      {t('visitor.carte.sos.suiviTriage', { niveau: suivi.triageNiveau })}
                    </p>
                  ) : null}
                  {suivi?.preuveQualite ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('visitor.carte.sos.suiviPreuve', { qualite: suivi.preuveQualite })}
                    </p>
                  ) : null}
                  {suivi?.deterioration?.note ? (
                    <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                      {t('visitor.carte.sos.suiviDeterioration', { note: suivi.deterioration.note })}
                    </p>
                  ) : null}
                  {statut !== 'TRAITEE' && statut !== 'FRAUDULEUSE' && statut !== 'CLOTUREE' && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      {t('visitor.carte.sos.suiviLive')}
                    </p>
                  )}
                </div>
              </div>

              {/* Frise de progression */}
              <ol className="space-y-0">
                {etapes
                  .filter((etape: any) => !etape.ignore)
                  .map((etape: any, index, liste) => {
                    const Icone = etape.icone
                    return (
                      <li key={etape.cle} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <span
                            className={`flex h-8 w-8 items-center justify-center rounded-full border-2 ${
                              etape.fait
                                ? 'border-emerald-500 bg-emerald-500 text-white'
                                : etape.encours
                                  ? 'border-red-500 bg-red-50 text-red-600 animate-pulse'
                                  : 'border-slate-200 bg-white text-slate-400 dark:border-white/15 dark:bg-slate-900'
                            } ${etape.variante === 'erreur' ? 'border-amber-500 bg-amber-500 text-white' : ''}`}
                          >
                            <Icone className="h-4 w-4" />
                          </span>
                          {index < liste.length - 1 && (
                            <span
                              className={`my-1 w-0.5 flex-1 ${etape.fait ? 'bg-emerald-400' : 'bg-slate-200 dark:bg-white/10'}`}
                            />
                          )}
                        </div>
                        <p
                          className={`pb-3 text-sm ${
                            etape.fait
                              ? 'font-semibold text-slate-800 dark:text-slate-100'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {t(`visitor.carte.sos.${etape.cle}`)}
                        </p>
                      </li>
                    )
                  })}
              </ol>

              {/* Contact établissement */}
              {suivi?.etablissement && (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-slate-800">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {suivi.etablissement.nom}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t('visitor.carte.sos.targetLabel')}</p>
                  </div>
                  {suivi.etablissement.telephone && (
                    <a
                      href={`tel:${suivi.etablissement.telephone}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-600 text-white transition hover:bg-red-700"
                      aria-label={t('visitor.carte.sos.callTitle')}
                      title={t('visitor.carte.sos.callTitle')}
                    >
                      <Phone className="h-4 w-4" />
                    </a>
                  )}
                </div>
              )}

              <p className="text-center text-xs text-slate-400 dark:text-slate-500">
                {t('visitor.carte.sos.callNumber')}
              </p>

              <button
                type="button"
                onClick={reset}
                className="w-full rounded-xl bg-red-600 py-3 text-sm font-semibold text-white transition hover:bg-red-700"
              >
                {t('visitor.carte.sos.newAlerte')}
              </button>
            </div>
          ) : !position ? (
            /* Pas de position */
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
                <LocateFixed className="h-8 w-8" />
              </span>
              <div>
                <p className="font-semibold text-slate-950 dark:text-white">{t('visitor.carte.sos.noPositionTitle')}</p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('visitor.carte.sos.noPositionDesc')}</p>
              </div>
              <button
                type="button"
                onClick={onLocate}
                className="inline-flex items-center gap-2 rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary-700"
              >
                <LocateFixed className="h-4 w-4" />
                {t('visitor.carte.sos.locateCta')}
              </button>
            </div>
          ) : (
            /* Formulaire + preuve caméra */
            <div className="space-y-4">
              {/* Établissement ciblé */}
              <div className="rounded-xl border border-primary-100 bg-primary-50/60 px-3 py-2.5 dark:border-primary-400/20 dark:bg-primary-400/10">
                <p className="text-[11px] font-semibold text-primary-700 dark:text-primary-300">
                  {t('visitor.carte.sos.targetLabel')}
                </p>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {etablissementNom ?? t('visitor.carte.sos.targetAuto')}
                </p>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300">{t('visitor.carte.sos.description')}</p>

              {/* Preuve caméra */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-slate-800/60">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <Camera className="mr-1 inline h-3.5 w-3.5" />
                      {t('visitor.carte.sos.cameraTitle')}
                    </p>
                    <p className="text-xs leading-4 text-slate-500 dark:text-slate-400">
                      {t('visitor.carte.sos.cameraDesc')}
                    </p>
                  </div>
                  {preuve && (
                    <button
                      type="button"
                      onClick={retakePhoto}
                      className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {t('visitor.carte.sos.cameraRetake')}
                    </button>
                  )}
                </div>

                {preuve ? (
                  preuveIsVideo ? (
                    <>
                      <div className="relative overflow-hidden rounded-xl border border-emerald-300 dark:border-emerald-500/40">
                        <video src={previewUrl ?? preuve ?? undefined} controls playsInline preload="metadata" className="max-h-48 w-full bg-black object-contain" />
                        <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white">
                          <CheckCircle2 className="h-3 w-3" />
                          {t('visitor.carte.sos.cameraVideoReady')}
                        </span>
                      </div>
                      {videoMeta && (
                        <p className="mt-1 text-center text-[11px] text-slate-500 dark:text-slate-400">
                          {t('visitor.carte.sos.cameraVideoInfo', { secs: videoMeta.secs, mo: videoMeta.mo })}
                        </p>
                      )}
                    </>
                  ) : (
                  <div className="relative overflow-hidden rounded-xl border border-emerald-300 dark:border-emerald-500/40">
                    <img src={preuve} alt={t('visitor.carte.sos.cameraCaptured')} className="max-h-48 w-full object-cover" />
                    <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white">
                      <CheckCircle2 className="h-3 w-3" />
                      {t('visitor.carte.sos.cameraCaptured')}
                    </span>
                  </div>
                  )
                ) : cameraState === 'live' ? (
                  <>
                    {mediaRecorderSupported && (
                      <div role="tablist" aria-label={t('visitor.carte.sos.cameraModeLabel')} className="mb-2 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/10">
                        {(['photo', 'video'] as const).map((modeOption) => (
                          <button
                            key={modeOption}
                            type="button"
                            role="tab"
                            aria-selected={preuveMode === modeOption}
                            onClick={() => {
                              if (modeOption === preuveMode) return
                              stopRecording(true)
                              setPreuveMode(modeOption)
                              if (modeOption === 'video') autoVideoRef.current = true
                            }}
                            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${preuveMode === modeOption ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'}`}
                          >
                            {modeOption === 'photo' ? <Camera className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
                            {t(modeOption === 'photo' ? 'visitor.carte.sos.cameraModePhoto' : 'visitor.carte.sos.cameraModeVideo')}
                          </button>
                        ))}
                      </div>
                    )}
                    {mediaRecorderSupported && (
                      <p className="mb-2 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                        {t('visitor.carte.sos.preuveVideoHint')}
                      </p>
                    )}
                    {preuveMode === 'video' ? (
                      <div className="relative overflow-hidden rounded-xl border border-slate-300 dark:border-white/15">
                        <video ref={videoRef} playsInline muted autoPlay className="max-h-48 w-full bg-black object-cover" />
                        <span className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-red-600 px-2 py-1 text-[11px] font-semibold text-white">
                          <span className={`h-2 w-2 rounded-full bg-white ${recording ? 'animate-pulse' : ''}`} aria-hidden />
                          {t('visitor.carte.sos.cameraRecording')} 0:{String(Math.min(recordSecs, 99)).padStart(2, '0')} / 0:{String(MAX_VIDEO_SECS).padStart(2, '0')}
                        </span>
                        {compressing ? (
                          <p className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-900">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            {t('visitor.carte.sos.cameraCompressing')}
                          </p>
                        ) : recording ? (
                          <button
                            type="button"
                            onClick={() => stopRecording()}
                            className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-100"
                          >
                            <Square className="h-4 w-4" />
                            {t('visitor.carte.sos.cameraStop')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => { autoVideoRef.current = false; startRecording() }}
                            className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-100"
                          >
                            <Video className="h-4 w-4" />
                            {t('visitor.carte.sos.cameraRecord')}
                          </button>
                        )}
                      </div>
                    ) : (
                    <div className="relative overflow-hidden rounded-xl border border-slate-300 dark:border-white/15">
                      <video ref={videoRef} playsInline muted autoPlay className="max-h-48 w-full bg-black object-cover" />
                      <button
                        type="button"
                        onClick={capturePhoto}
                        className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-100"
                      >
                        <Camera className="h-4 w-4" />
                        {t('visitor.carte.sos.cameraCapture')}
                      </button>
                    </div>
                    )}
                  </>
                ) : cameraBloquee || sansCamera ? (
                  <div className="space-y-2">
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-dashed border-slate-300 bg-white p-3 dark:border-white/15 dark:bg-slate-900">
                      <input
                        type="checkbox"
                        checked={sansCamera}
                        onChange={(event) => setSansCamera(event.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
                      />
                      <span className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                          <VideoOff className="h-3.5 w-3.5" />
                          {cameraBloquee ? t('visitor.carte.sos.cameraDenied') : t('visitor.carte.sos.noCameraLabel')}
                        </span>
                        {cameraState === 'denied' && <>{t('visitor.carte.sos.cameraDeniedDesc')}</>}
                        {cameraState === 'unsupported' && <>{t('visitor.carte.sos.cameraUnsupported')}</>}
                        {!cameraBloquee && <>{t('visitor.carte.sos.noCameraHint')}</>}
                      </span>
                    </label>
                    {cameraState === 'denied' && (
                      <button
                        type="button"
                        onClick={retryCamera}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/15 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {t('visitor.carte.sos.cameraRetry')}
                      </button>
                    )}
                    {/* Repli sans caméra : import d'une image ou d'une vidéo déjà
                        présente sur l'appareil (< 20 Mo). Sans ce repli, une
                        permission refusée bloque l'envoi de l'alerte. */}
                    <label className="flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-primary-400 bg-primary-50/50 px-3 py-3 text-center transition hover:bg-primary-50 dark:border-primary-500/40 dark:bg-primary-500/10 dark:hover:bg-primary-500/20">
                      <Upload className="h-4 w-4 text-primary-600 dark:text-primary-300" />
                      <span className="text-xs font-semibold text-primary-800 dark:text-primary-200">
                        {t('visitor.carte.sos.importTitle')}
                      </span>
                      <span className="text-[11px] leading-4 text-slate-500 dark:text-slate-400">
                        {t('visitor.carte.sos.importHint')}
                      </span>
                      <input
                        type="file"
                        accept="image/*,video/mp4,video/webm"
                        className="hidden"
                        onChange={(event) => {
                          const fichier = event.target.files?.[0]
                          event.target.value = ''
                          void importerPreuve(fichier)
                        }}
                      />
                    </label>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/15 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Camera className="h-4 w-4" />
                    {t('visitor.carte.sos.cameraEnable')}
                  </button>
                )}
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('visitor.carte.sos.telephoneLabel')}
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={telephone}
                  onChange={(event) => setTelephone(event.target.value)}
                  placeholder={user?.telephone || '+237 …'}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 dark:border-white/10 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t('visitor.carte.sos.descriptionLabel')}
                </span>
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={t('visitor.carte.sos.descriptionPlaceholder')}
                  rows={3}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 dark:border-white/10 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500"
                />
              </label>

              {/* Triage : âge + grossesse (priorité enfants, seniors, femmes enceintes) */}
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {t('visitor.carte.sos.ageLabel')}
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={120}
                    value={agePatient}
                    onChange={(event) => setAgePatient(event.target.value)}
                    placeholder={t('visitor.carte.sos.agePlaceholder')}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 dark:border-white/10 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500"
                  />
                </label>
                <label className="flex cursor-pointer items-end gap-2 pb-2.5">
                  <input
                    type="checkbox"
                    checked={enceinte}
                    onChange={(event) => setEnceinte(event.target.checked)}
                    className="h-5 w-5 rounded border-slate-300 text-red-600 focus:ring-red-500"
                  />
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('visitor.carte.sos.enceinteLabel')}</span>
                </label>
              </div>

              {error && <p className="text-sm font-semibold text-red-600 dark:text-red-400">{error}</p>}

              {/* Urgence vitale déclarée : triage immédiat côté médecins */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-red-200 bg-red-50 p-3 dark:border-red-500/30 dark:bg-red-500/10">
                <input
                  type="checkbox"
                  checked={urgenceVitale}
                  onChange={(event) => setUrgenceVitale(event.target.checked)}
                  className="mt-0.5 h-5 w-5 rounded border-red-300 text-red-600 focus:ring-red-500"
                />
                <span>
                  <span className="block text-sm font-semibold text-red-700 dark:text-red-300">{t('visitor.carte.sos.urgenceVitaleLabel')}</span>
                  <span className="mt-0.5 block text-xs leading-5 text-red-600/80 dark:text-red-400/80">{t('visitor.carte.sos.urgenceVitaleDesc')}</span>
                </span>
              </label>

              <button
                type="button"
                onClick={handleSend}
                disabled={sending || !preuveOk}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-3.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? t('visitor.carte.sos.sending') : t('visitor.carte.sos.send')}
              </button>
              {!preuveOk && (
                <p className="-mt-2 text-center text-xs text-slate-400 dark:text-slate-500">
                  {t('visitor.carte.sos.cameraRequired')}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
