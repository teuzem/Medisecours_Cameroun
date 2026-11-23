'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, X } from 'lucide-react'
import api from '@/api/axios'
import { usePhotoSrc } from '@/hooks/usePhotoSrc'
import styles from './HospitalisationsWorkspace.module.css'
import type { Hospitalisation, HospitalBedNode, HospitalRoomNode, HospitalServiceNode } from './types'

type Props = {
  open: boolean
  onClose: () => void
  onSubmit: (payload: Record<string, unknown>) => Promise<void> | void
  services: HospitalServiceNode[]
  stay?: Hospitalisation | null
}

type PatientResult = {
  id: string
  nom: string
  prenom: string
  telephone?: string | null
  email?: string | null
  photoProfil?: string | null
  quartier?: string | null
  region?: string | null
  departement?: string | null
  groupeSanguin?: string | null
  allergies?: string[] | null
  contactsUrgence?: Array<{ nom?: string; telephone?: string; lien?: string }> | null
  grossesseDeclaree?: boolean
  createdAt?: string | null
}
type TeamMember = { id: string; nom: string; type: string }

const MODES = ['PROGRAMME', 'CONSULTATION', 'URGENCE', 'TRANSFERT', 'NAISSANCE']
const SORTIES = ['GUERISON', 'AMELIORE', 'STATIONNAIRE', 'TRANSFERT', 'DECES', 'CONTRE_AVIS', 'DEPART', 'DOMICILE_ACCOMPAGNE']
const PRESENCES = ['JOUR', 'NUIT', 'INTERDITE']

function toLocalInput(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16)
}

function Field({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <label className={`${styles.field}${full ? ` ${styles.full}` : ''}`}>
      <span className={styles.label}>{label}</span>
      {children}
    </label>
  )
}

function fullName(patient: PatientResult): string {
  return `${patient.prenom ?? ''} ${patient.nom ?? ''}`.replace(/\s+/g, ' ').trim() || 'Patient sans nom'
}

function initials(patient: PatientResult): string {
  return `${patient.prenom?.[0] ?? ''}${patient.nom?.[0] ?? ''}`.toUpperCase() || '?'
}

function formatDate(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }).format(date)
}

/** Carte horizontale du patient : photo de profil réelle ou initiales,
 *  identité et données utiles à l'admission (contact, groupe sanguin,
 *  allergies, contacts d'urgence, grossesse, lieu, ancienneté). */
function PatientProfileCard({ patient }: { patient: PatientResult }) {
  const { src, onError } = usePhotoSrc(patient.photoProfil)
  const contacts = patient.contactsUrgence ?? []
  const allergies = patient.allergies ?? []
  return (
    <div className={styles.patientCard}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" onError={onError} className={styles.patientAvatar} />
      ) : (
        <span className={styles.patientAvatarFallback}>{initials(patient)}</span>
      )}
      <div className={styles.patientCardBody}>
        <div className={styles.patientCardHead}>
          <p className={styles.patientCardName}>{fullName(patient)}</p>
          <span className={styles.patientCardBadge}>Patient</span>
        </div>
        <p className={styles.patientCardId}>Dossier n° {patient.id.slice(0, 8)}</p>
        <div className={styles.patientMetaGrid}>
          <span><strong>Téléphone</strong>{patient.telephone || '—'}</span>
          <span><strong>E-mail</strong>{patient.email || '—'}</span>
          <span><strong>Groupe sanguin</strong>{patient.groupeSanguin || '—'}</span>
          <span><strong>Allergies</strong>{allergies.length ? allergies.join(', ') : 'Aucune connue'}</span>
          <span><strong>Localisation</strong>{[patient.quartier, patient.departement, patient.region].filter(Boolean).join(', ') || '—'}</span>
          <span><strong>Inscrit le</strong>{formatDate(patient.createdAt)}</span>
          {patient.grossesseDeclaree && <span className={styles.patientPregnancy}>Grossesse déclarée</span>}
          {contacts.length > 0 && (
            <span className={styles.patientContact}>
              <strong>Contact d’urgence</strong>
              {contacts.map((c, i) => `${c.nom ?? 'Contact'}${c.lien ? ` (${c.lien})` : ''} · ${c.telephone ?? '—'}`).join(' / ')}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function PatientPicker({ value, selected, onChange }: {
  value: string
  selected: PatientResult | null
  onChange: (id: string, patient: PatientResult) => void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PatientResult[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (query.trim().length < 2) return
    let cancelled = false
    setLoading(true)
    const timer = setTimeout(() => {
      void api.get('/api/hospitalisation/patients', { params: { q: query.trim() } })
        .then((response) => {
          if (!cancelled) setResults(response.data?.items ?? [])
        })
        .catch(() => { if (!cancelled) setResults([]) })
        .finally(() => { if (!cancelled) setLoading(false) })
    }, 250)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [query])

  return (
    <div className={styles.field}>
      <span className={styles.label}>{t('hospitalisations.form.patient')}</span>
      <div className={styles.searchBox}>
        <Search className={styles.searchIcon} size={15} aria-hidden="true" />
        <input
          className={styles.input}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            if (event.target.value.trim().length < 2) setResults([])
          }}
          placeholder={t('hospitalisations.search.placeholder')}
          aria-label={t('hospitalisations.form.patient')}
        />
        {loading && <span className={styles.searchLoading}>…</span>}
        {results.length > 0 && (
          <div className={styles.suggestions}>
            {results.map((patient) => (
              <button
                type="button"
                key={patient.id}
                className={styles.suggestionCard}
                onClick={() => {
                  onChange(patient.id, patient)
                  setQuery('')
                  setResults([])
                }}
              >
                <PatientProfileCard patient={patient} />
              </button>
            ))}
          </div>
        )}
      </div>
      {selected ? (
        <div className={styles.selectedPatient}>
          <PatientProfileCard patient={selected} />
          <button
            type="button"
            className={styles.changePatient}
            onClick={() => onChange('', selected)}
            aria-label={t('hospitalisations.actions.cancel')}
          >
            <X size={13} aria-hidden="true" /> Changer
          </button>
        </div>
      ) : (
        <p className={styles.help}>{value ? `${t('hospitalisations.form.patient')} : ${value}` : t('hospitalisations.form.patientHelp')}</p>
      )}
    </div>
  )
}

function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer: React.ReactNode }) {
  const { t } = useTranslation()
  if (!open) return null
  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <div className={styles.modalHead}>
          <h3 className={styles.modalTitle}>{title}</h3>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label={t('hospitalisations.detail.close')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.modalBody}>{children}</div>
        <div className={styles.modalFoot}>{footer}</div>
      </div>
    </div>
  )
}

export function AdmissionModal({ open, onClose, onSubmit, services }: Props) {
  const { t } = useTranslation()
  const [patientId, setPatientId] = useState('')
  const [patient, setPatient] = useState<PatientResult | null>(null)
  const [serviceId, setServiceId] = useState('')
  const [modeEntree, setModeEntree] = useState('CONSULTATION')
  const [dateAdmission, setDateAdmission] = useState(toLocalInput(new Date().toISOString()))
  const [motif, setMotif] = useState('')
  const [diagnostic, setDiagnostic] = useState('')
  const [avance, setAvance] = useState('0')
  const [gardePresent, setGardePresent] = useState(false)
  const [gardeNom, setGardeNom] = useState('')

  const rooms = services.find((item) => String(item.id) === serviceId)?.chambres ?? []
  const beds = rooms.flatMap((room) => room.lits ?? []).filter((bed) => bed.statut === 'LIBRE')
  const [roomId, setRoomId] = useState('')
  const [bedId, setBedId] = useState('')

  const changeService = (value: string) => {
    setServiceId(value)
    setRoomId('')
    setBedId('')
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('hospitalisations.actions.new')}
      footer={
        <>
          <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={onClose}>{t('hospitalisations.actions.cancel')}</button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnMint}`}
            onClick={() => void onSubmit({
              patientId,
              serviceId: serviceId ? Number(serviceId) : null,
              chambreId: roomId ? Number(roomId) : null,
              litId: bedId ? Number(bedId) : null,
              modeEntree,
              dateAdmission: dateAdmission ? new Date(dateAdmission).toISOString() : null,
              motif,
              diagnosticEntree: diagnostic,
              avance: Number(avance) || 0,
              gardeMaladePresent: gardePresent,
              gardeMaladeNom: gardeNom || null,
            })}
          >
            {t('hospitalisations.actions.save')}
          </button>
        </>
      }
    >
      <PatientPicker
        value={patientId}
        selected={patient}
        onChange={(id, profile) => {
          setPatientId(id)
          setPatient(id ? profile : null)
        }}
      />
      <div className={styles.configGrid}>
        <Field label={t('hospitalisations.form.modeEntree')}>
          <select className={styles.select} value={modeEntree} onChange={(event) => setModeEntree(event.target.value)}>
            {MODES.map((mode) => <option key={mode} value={mode}>{t(`hospitalisations.modes.${mode}`)}</option>)}
          </select>
        </Field>
        <Field label={t('hospitalisations.form.dateAdmission')}>
          <input className={styles.input} type="datetime-local" value={dateAdmission} onChange={(event) => setDateAdmission(event.target.value)} />
        </Field>
        <Field label={t('hospitalisations.form.service')}>
          <select className={styles.select} value={serviceId} onChange={(event) => changeService(event.target.value)}>
            <option value="">{t('hospitalisations.filters.all')}</option>
            {services.filter((item) => item.actif).map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
          </select>
        </Field>
        <Field label={t('hospitalisations.form.chambre')}>
          <select className={styles.select} value={roomId} onChange={(event) => { setRoomId(event.target.value); setBedId('') }}>
            <option value="">{t('hospitalisations.filters.all')}</option>
            {rooms.map((room) => <option key={room.id} value={room.id}>{room.numero}{room.libelle ? ` · ${room.libelle}` : ''}</option>)}
          </select>
        </Field>
        <Field label={t('hospitalisations.form.lit')}>
          <select className={styles.select} value={bedId} onChange={(event) => setBedId(event.target.value)}>
            <option value="">{t('hospitalisations.filters.all')}</option>
            {beds.map((bed: HospitalBedNode) => <option key={bed.id} value={bed.id}>{bed.numero}</option>)}
          </select>
        </Field>
        <Field label={t('hospitalisations.form.avance')}>
          <input className={styles.input} type="number" min="0" step="1" value={avance} onChange={(event) => setAvance(event.target.value)} />
        </Field>
        <Field label={t('hospitalisations.form.motif')} full>
          <input className={styles.input} value={motif} onChange={(event) => setMotif(event.target.value)} />
        </Field>
        <Field label={t('hospitalisations.form.diagnostic')} full>
          <textarea className={styles.textarea} value={diagnostic} onChange={(event) => setDiagnostic(event.target.value)} />
        </Field>
      </div>
      <label className={styles.checkField}>
        <input type="checkbox" checked={gardePresent} onChange={(event) => setGardePresent(event.target.checked)} />
        {t('hospitalisations.form.gardeMaladePresent')}
      </label>
      {gardePresent && (
        <Field label={t('hospitalisations.form.gardeMaladeNom')}>
          <input className={styles.input} value={gardeNom} onChange={(event) => setGardeNom(event.target.value)} />
        </Field>
      )}
    </Modal>
  )
}

export function TransferModal({ open, onClose, onSubmit, services, stay }: Props) {
  const { t } = useTranslation()
  const [serviceId, setServiceId] = useState(String(stay?.serviceId ?? ''))
  const rooms = services.find((item) => String(item.id) === serviceId)?.chambres ?? []
  const [roomId, setRoomId] = useState(String(stay?.chambreId ?? ''))
  const [bedId, setBedId] = useState(String(stay?.litId ?? ''))

  const beds = rooms.flatMap((room) => room.lits ?? []).filter((bed) => bed.statut === 'LIBRE' || bed.id === stay?.litId) as HospitalBedNode[]

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('hospitalisations.actions.transfer')}
      footer={
        <>
          <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={onClose}>{t('hospitalisations.actions.cancel')}</button>
          <button type="button" className={styles.btn} onClick={() => void onSubmit({
            serviceId: Number(serviceId),
            chambreId: roomId ? Number(roomId) : null,
            litId: bedId ? Number(bedId) : null,
          })}>{t('hospitalisations.actions.save')}</button>
        </>
      }
    >
      <div className={styles.configGrid}>
        <Field label={t('hospitalisations.form.service')}>
          <select className={styles.select} value={serviceId} onChange={(event) => { setServiceId(event.target.value); setRoomId(''); setBedId('') }}>
            {services.filter((item) => item.actif).map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
          </select>
        </Field>
        <Field label={t('hospitalisations.form.chambre')}>
          <select className={styles.select} value={roomId} onChange={(event) => { setRoomId(event.target.value); setBedId('') }}>
            <option value="">{t('hospitalisations.filters.all')}</option>
            {rooms.map((room: HospitalRoomNode) => <option key={room.id} value={room.id}>{room.numero}</option>)}
          </select>
        </Field>
        <Field label={t('hospitalisations.form.lit')}>
          <select className={styles.select} value={bedId} onChange={(event) => setBedId(event.target.value)}>
            <option value="">{t('hospitalisations.filters.all')}</option>
            {beds.map((bed) => <option key={bed.id} value={bed.id}>{bed.numero}</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  )
}

export function DischargeModal({ open, onClose, onSubmit, stay }: Props) {
  const { t } = useTranslation()
  const [typeSortie, setTypeSortie] = useState('GUERISON')
  const [dateSortie, setDateSortie] = useState(toLocalInput(new Date().toISOString()))
  const [destination, setDestination] = useState('')
  const [compteRendu, setCompteRendu] = useState('')
  const [ordonnance, setOrdonnance] = useState('')
  const [signataireNom, setSignataireNom] = useState('')
  const [fonction, setFonction] = useState(t('hospitalisations.form.fonction'))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('hospitalisations.actions.discharge')}
      footer={
        <>
          <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={onClose}>{t('hospitalisations.actions.cancel')}</button>
          <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void onSubmit({
            typeSortie,
            dateSortie: dateSortie ? new Date(dateSortie).toISOString() : new Date().toISOString(),
            destination,
            compteRenduSortie: compteRendu,
            ordonnanceSortie: ordonnance,
            signataireNom,
            signataireFonction: fonction,
          })}>{t('hospitalisations.actions.save')}</button>
        </>
      }
    >
      <p className={styles.help}>{stay ? `${stay.numero} · ${stay.patientNom}` : ''}</p>
      <div className={styles.configGrid}>
        <Field label={t('hospitalisations.form.typeSortie')}>
          <select className={styles.select} value={typeSortie} onChange={(event) => setTypeSortie(event.target.value)}>
            {SORTIES.map((mode) => <option key={mode} value={mode}>{t(`hospitalisations.sorties.${mode}`)}</option>)}
          </select>
        </Field>
        <Field label={t('hospitalisations.form.dateSortie')}>
          <input className={styles.input} type="datetime-local" value={dateSortie} onChange={(event) => setDateSortie(event.target.value)} />
        </Field>
        <Field label={t('hospitalisations.form.destination')}>
          <input className={styles.input} value={destination} onChange={(event) => setDestination(event.target.value)} />
        </Field>
        <Field label={t('hospitalisations.form.signataire')}>
          <input className={styles.input} value={signataireNom} onChange={(event) => setSignataireNom(event.target.value)} />
        </Field>
        <Field label={t('hospitalisations.form.fonction')}>
          <input className={styles.input} value={fonction} onChange={(event) => setFonction(event.target.value)} />
        </Field>
      </div>
      <Field label={t('hospitalisations.form.compteRendu')} full>
        <textarea className={styles.textarea} value={compteRendu} onChange={(event) => setCompteRendu(event.target.value)} />
      </Field>
      <Field label={t('hospitalisations.form.ordonnance')} full>
        <textarea className={styles.textarea} value={ordonnance} onChange={(event) => setOrdonnance(event.target.value)} />
      </Field>
    </Modal>
  )
}

export function ArchiveModal({ open, onClose, onSubmit, stay }: Props) {
  const { t } = useTranslation()
  const [cote, setCote] = useState('')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('hospitalisations.actions.archive')}
      footer={
        <>
          <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={onClose}>{t('hospitalisations.actions.cancel')}</button>
          <button type="button" className={styles.btn} onClick={() => void onSubmit({ cote })}>{t('hospitalisations.actions.save')}</button>
        </>
      }
    >
      <p className={styles.help}>{stay ? `${stay.numero} · ${stay.patientNom}` : ''}</p>
      <Field label={t('hospitalisations.form.cote')}>
        <input className={styles.input} value={cote} onChange={(event) => setCote(event.target.value)} placeholder={t('hospitalisations.form.cote')} />
      </Field>
    </Modal>
  )
}

export function LoanModal({ open, onClose, onSubmit, stay }: Props) {
  const { t } = useTranslation()
  const [nom, setNom] = useState('')
  const [service, setService] = useState('')
  const [motif, setMotif] = useState('')
  const [retour, setRetour] = useState('')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('hospitalisations.actions.loan')}
      footer={
        <>
          <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={onClose}>{t('hospitalisations.actions.cancel')}</button>
          <button type="button" className={styles.btn} onClick={() => void onSubmit({
            emprunteurNom: nom,
            emprunteurService: service || null,
            motif: motif || null,
            dateRetourPrevue: retour ? new Date(retour).toISOString() : null,
          })}>{t('hospitalisations.actions.save')}</button>
        </>
      }
    >
      <p className={styles.help}>{stay ? `${stay.numero} · ${stay.patientNom}` : ''}</p>
      <div className={styles.configGrid}>
        <Field label={t('hospitalisations.form.emprunteur')}>
          <input className={styles.input} value={nom} onChange={(event) => setNom(event.target.value)} />
        </Field>
        <Field label={t('hospitalisations.form.emprunteurService')}>
          <input className={styles.input} value={service} onChange={(event) => setService(event.target.value)} />
        </Field>
        <Field label={t('hospitalisations.form.dateRetourPrevue')}>
          <input className={styles.input} type="date" value={retour} onChange={(event) => setRetour(event.target.value)} />
        </Field>
        <Field label={t('hospitalisations.form.pretMotif')} full>
          <textarea className={styles.textarea} value={motif} onChange={(event) => setMotif(event.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
