'use client'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BedDouble, DoorOpen, Plus, Stethoscope } from 'lucide-react'
import api from '@/api/axios'
import styles from './HospitalisationsWorkspace.module.css'
import type { HospitalisationConfig, HospitalBedNode, HospitalServiceNode } from './types'

type Props = {
  apiBase: string
  config: HospitalisationConfig | null
  services: HospitalServiceNode[]
  canEdit: boolean
  onChanged: () => void
  notify: (message: string, kind?: 'success' | 'error') => void
}

const SERVICE_TYPES = ['MEDECINE', 'CHIRURGIE', 'MATERNITE', 'PEDIATRIE', 'URGENCES', 'BLOC', 'REANIMATION', 'AUTRE']
const CONFORTS = ['ORDINAIRE', 'INDIVIDUEL', 'VIP', 'SUITE', 'REANIMATION']
const BED_STATES = ['LIBRE', 'OCCUPE', 'NETTOYAGE', 'RESERVE', 'ISOLEMENT', 'HORS_SERVICE']

export default function HospitalisationConfigPanel({ apiBase, config, services, canEdit, onChanged, notify }: Props) {
  const { t } = useTranslation()
  const [form, setForm] = useState<HospitalisationConfig | null>(config)
  const [serviceOpen, setServiceOpen] = useState(false)
  const [roomFor, setRoomFor] = useState<number | null>(null)
  const [bedFor, setBedFor] = useState<number | null>(null)
  const [service, setService] = useState({ code: '', nom: '', type: 'MEDECINE' })
  const [room, setRoom] = useState({ numero: '', libelle: '', confort: 'ORDINAIRE', capacite: '1', tarifNuit: '0' })
  const [bed, setBed] = useState({ numero: '', statut: 'LIBRE', type: 'STANDARD' })

  const current = form ?? config
  if (!current) {
    return <div className={styles.loading}>{t('hospitalisations.table.loading')}</div>
  }

  const saveConfig = async () => {
    try {
      await api.put(`${apiBase}/config`, {
        prefixeNumero: current.prefixeNumero,
        devise: current.devise,
        tarifNuitDefaut: current.tarifNuitDefaut,
        cautionDefaut: current.cautionDefaut,
        conservationAnnees: current.conservationAnnees,
        gardeMaladeAutorise: current.gardeMaladeAutorise,
        gardeMaladeNuitAutorisee: current.gardeMaladeNuitAutorisee,
        actif: current.actif,
        commodites: current.commodites,
      })
      notify(t('hospitalisations.messages.configSaved'))
      onChanged()
    } catch {
      notify(t('hospitalisations.messages.error'), 'error')
    }
  }

  const createService = async () => {
    try {
      await api.post(`${apiBase}/services`, service)
      setService({ code: '', nom: '', type: 'MEDECINE' })
      setServiceOpen(false)
      notify(t('hospitalisations.messages.serviceSaved'))
      onChanged()
    } catch {
      notify(t('hospitalisations.messages.error'), 'error')
    }
  }

  const createRoom = async (serviceId: number) => {
    try {
      await api.post(`${apiBase}/chambres`, { ...room, serviceId, capacite: Number(room.capacite), tarifNuit: Number(room.tarifNuit) })
      setRoom({ numero: '', libelle: '', confort: 'ORDINAIRE', capacite: '1', tarifNuit: '0' })
      setRoomFor(null)
      notify(t('hospitalisations.messages.roomSaved'))
      onChanged()
    } catch {
      notify(t('hospitalisations.messages.error'), 'error')
    }
  }

  const createBed = async (roomId: number) => {
    try {
      await api.post(`${apiBase}/lits`, { ...bed, chambreId: roomId })
      setBed({ numero: '', statut: 'LIBRE', type: 'STANDARD' })
      setBedFor(null)
      notify(t('hospitalisations.messages.bedSaved'))
      onChanged()
    } catch {
      notify(t('hospitalisations.messages.error'), 'error')
    }
  }

  const setBedStatus = async (item: HospitalBedNode, statut: string) => {
    try {
      await api.put(`${apiBase}/lits/${item.id}/statut`, { statut })
      notify(t('hospitalisations.messages.bedSaved'))
      onChanged()
    } catch {
      notify(t('hospitalisations.messages.error'), 'error')
    }
  }

  const patch = (values: Partial<HospitalisationConfig>) => setForm({ ...current, ...values })

  return (
    <div className={styles.wrap}>
      <div className={styles.configSection}>
        <h3 className={styles.sectionTitle}><Stethoscope size={16} aria-hidden="true" />{t('hospitalisations.page.config')}</h3>
        <div className={styles.configGrid}>
          <label className={styles.field}>
            <span className={styles.label}>{t('hospitalisations.config.prefixe')}</span>
            <input className={styles.input} value={current.prefixeNumero} disabled={!canEdit} onChange={(event) => patch({ prefixeNumero: event.target.value })} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('hospitalisations.config.devise')}</span>
            <input className={styles.input} value={current.devise} disabled={!canEdit} onChange={(event) => patch({ devise: event.target.value })} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('hospitalisations.config.tarifNuit')}</span>
            <input className={styles.input} type="number" min="0" value={current.tarifNuitDefaut} disabled={!canEdit} onChange={(event) => patch({ tarifNuitDefaut: Number(event.target.value) })} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('hospitalisations.config.caution')}</span>
            <input className={styles.input} type="number" min="0" value={current.cautionDefaut} disabled={!canEdit} onChange={(event) => patch({ cautionDefaut: Number(event.target.value) })} />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{t('hospitalisations.config.conservation')}</span>
            <input className={styles.input} type="number" min="1" value={current.conservationAnnees} disabled={!canEdit} onChange={(event) => patch({ conservationAnnees: Number(event.target.value) })} />
          </label>
          <label className={styles.checkField}>
            <input type="checkbox" checked={current.gardeMaladeAutorise} disabled={!canEdit} onChange={(event) => patch({ gardeMaladeAutorise: event.target.checked })} />
            {t('hospitalisations.config.gardeAutorise')}
          </label>
          <label className={styles.checkField}>
            <input type="checkbox" checked={current.gardeMaladeNuitAutorisee} disabled={!canEdit} onChange={(event) => patch({ gardeMaladeNuitAutorisee: event.target.checked })} />
            {t('hospitalisations.config.gardeNuit')}
          </label>
        </div>
        {canEdit && (
          <div className={styles.modalFoot}>
            <button type="button" className={`${styles.btn} ${styles.btnMint}`} onClick={() => void saveConfig()}>{t('hospitalisations.actions.save')}</button>
          </div>
        )}
      </div>

      <div className={styles.configSection}>
        <div className={styles.treeServiceHead}>
          <h3 className={styles.sectionTitle}><DoorOpen size={16} aria-hidden="true" />{t('hospitalisations.page.config')}</h3>
          {canEdit && (
            <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => setServiceOpen((value) => !value)}>
              <Plus size={14} aria-hidden="true" />{t('hospitalisations.actions.addService')}
            </button>
          )}
        </div>

        {serviceOpen && (
          <div className={styles.configGrid} style={{ marginBottom: 14 }}>
            <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.code')}</span><input className={styles.input} value={service.code} onChange={(event) => setService({ ...service, code: event.target.value })} /></label>
            <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.nom')}</span><input className={styles.input} value={service.nom} onChange={(event) => setService({ ...service, nom: event.target.value })} /></label>
            <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.type')}</span><select className={styles.select} value={service.type} onChange={(event) => setService({ ...service, type: event.target.value })}>{SERVICE_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <div className={styles.modalFoot}><button type="button" className={styles.btn} onClick={() => void createService()}>{t('hospitalisations.actions.save')}</button></div>
          </div>
        )}

        <div className={styles.tree}>
          {services.map((item) => (
            <div key={item.id} className={styles.treeService}>
              <div className={styles.treeServiceHead}>
                <div>
                  <span className={styles.treeServiceName}>{item.nom}</span>
                  <span className={styles.muted}> · {item.code}</span>
                </div>
                {canEdit && <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => setRoomFor(roomFor === item.id ? null : item.id)}><Plus size={13} aria-hidden="true" />{t('hospitalisations.actions.addRoom')}</button>}
              </div>
              {roomFor === item.id && (
                <div className={styles.configGrid} style={{ marginTop: 10 }}>
                  <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.numero')}</span><input className={styles.input} value={room.numero} onChange={(event) => setRoom({ ...room, numero: event.target.value })} /></label>
                  <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.libelle')}</span><input className={styles.input} value={room.libelle} onChange={(event) => setRoom({ ...room, libelle: event.target.value })} /></label>
                  <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.confort')}</span><select className={styles.select} value={room.confort} onChange={(event) => setRoom({ ...room, confort: event.target.value })}>{CONFORTS.map((value) => <option key={value} value={value}>{t(`hospitalisations.comforts.${value}`)}</option>)}</select></label>
                  <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.capacite')}</span><input className={styles.input} type="number" min="1" value={room.capacite} onChange={(event) => setRoom({ ...room, capacite: event.target.value })} /></label>
                  <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.tarif')}</span><input className={styles.input} type="number" min="0" value={room.tarifNuit} onChange={(event) => setRoom({ ...room, tarifNuit: event.target.value })} /></label>
                  <div className={styles.modalFoot}><button type="button" className={styles.btn} onClick={() => void createRoom(item.id)}>{t('hospitalisations.actions.save')}</button></div>
                </div>
              )}
              <div className={styles.treeRooms}>
                {(item.chambres ?? []).map((chambre) => (
                  <div key={chambre.id} className={styles.treeRoom}>
                    <div className={styles.treeServiceHead}>
                      <span><strong>{chambre.numero}</strong>{chambre.libelle ? ` · ${chambre.libelle}` : ''} · {t(`hospitalisations.comforts.${chambre.confort}`)} · {chambre.capacite}</span>
                      {canEdit && <button type="button" className={`${styles.btn} ${styles.btnSmall} ${styles.btnGhost}`} onClick={() => setBedFor(bedFor === chambre.id ? null : chambre.id)}><Plus size={13} aria-hidden="true" />{t('hospitalisations.actions.addBed')}</button>}
                    </div>
                    {bedFor === chambre.id && (
                      <div className={styles.configGrid} style={{ marginTop: 8 }}>
                        <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.numero')}</span><input className={styles.input} value={bed.numero} onChange={(event) => setBed({ ...bed, numero: event.target.value })} /></label>
                        <label className={styles.field}><span className={styles.label}>{t('hospitalisations.config.etatLit')}</span><select className={styles.select} value={bed.statut} onChange={(event) => setBed({ ...bed, statut: event.target.value })}>{BED_STATES.map((value) => <option key={value} value={value}>{t(`hospitalisations.lits.${value}`)}</option>)}</select></label>
                        <div className={styles.modalFoot}><button type="button" className={styles.btn} onClick={() => void createBed(chambre.id)}>{t('hospitalisations.actions.save')}</button></div>
                      </div>
                    )}
                    <div className={styles.beds}>
                      {(chambre.lits ?? []).map((lit) => (
                        <button
                          key={lit.id}
                          type="button"
                          className={styles.bedChip}
                          title={t('hospitalisations.actions.status')}
                          disabled={!canEdit}
                          onClick={() => {
                            const next = BED_STATES[(BED_STATES.indexOf(lit.statut) + 1) % BED_STATES.length]
                            void setBedStatus(lit, next)
                          }}
                        >
                          <BedDouble size={13} aria-hidden="true" />
                          {lit.numero} · {t(`hospitalisations.lits.${lit.statut}`)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
