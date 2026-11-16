'use client'

import React from 'react'
import { useTranslation } from 'react-i18next'
import { HeartPulse } from 'lucide-react'
import type { EstablishmentSeal, MySignature } from '../../lib/documentSeals'

const DEEP = '#083A48'
const TEAL = '#0A4A5C'
const SOFT = '#BFE0DD'
const PANEL = '#F2FAF8'

type Props = {
  diagnostic?: string
  medicaments: Array<{ nom: string; posologie?: string; duree?: string }>
  recommandations?: string
  consultation?: any
  medecin?: any
  seal?: EstablishmentSeal | null
  signature?: MySignature | null
  reference?: string | null
}

/**
 * Ordonnance officielle (A4) — gabarit React de prévisualisation et de
 * capture jsPDF/html2canvas. Miroir visuel du template serveur
 * `templates/prescription/pdf.html.twig` (lettrehead établissement).
 */
export default function PrescriptionPDFTemplate({
  diagnostic = '',
  medicaments = [],
  recommandations = '',
  consultation,
  medecin,
  seal,
  signature,
  reference = null,
}: Props) {
  const { t, i18n } = useTranslation()
  const patient = consultation?.patient || {}
  const sealData = seal as EstablishmentSeal | null | undefined
  const signatureData = signature as MySignature | null | undefined
  const dirigeantSignature = sealData?.dirigeantSignature ?? null
  const doctorGrade = signatureData?.grade ? `${signatureData.grade} ` : ''
  const etablissementNom = sealData?.nom || t('admin.pdfTemplate.clinicName')
  const patientAge = patient?.age ?? patient?.ageAns ?? null
  const dateStr = new Date().toLocaleDateString(i18n.language.startsWith('en') ? 'en-GB' : 'fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
  const establishmentRef = sealData?.centreId ? t('admin.pdfTemplate.establishmentRef', { id: sealData.centreId }) : null

  return (
    <div
      id="prescription-pdf-content"
      style={{
        width: '794px', minHeight: '1123px', fontFamily: "'Source Sans 3', 'Segoe UI', sans-serif",
        background: '#fff', display: 'flex', flexDirection: 'column', position: 'relative', fontSize: '12px',
      }}
    >
      {/* ═══════════ EN-TÊTE ÉTABLISSEMENT ═══════════ */}
      <div style={{ padding: '22px 40px 0 40px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            {sealData?.cachetUrl ? null : (
              <div style={{ width: '56px', height: '56px', borderRadius: '14px', background: TEAL, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <HeartPulse style={{ width: '28px', height: '28px', color: '#fff' }} />
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <h1 style={{ color: DEEP, fontSize: '22px', fontWeight: 700, lineHeight: 1.15, margin: 0 }}>{etablissementNom}</h1>
              <p style={{ color: '#6B7280', fontSize: '8.5px', fontWeight: 700, letterSpacing: '1.6px', textTransform: 'uppercase', margin: '3px 0 0 0' }}>
                Établissement de santé
              </p>
              {sealData?.dirigeantNom ? (
                <p style={{ color: '#4B5563', fontSize: '8.5px', margin: '3px 0 0 0' }}>
                  Direction : {sealData.dirigeantNom}{sealData.dirigeantGrade ? ` · ${sealData.dirigeantGrade}` : ''}
                </p>
              ) : null}
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: '9px', lineHeight: 1.55, color: '#374151', flexShrink: 0 }}>
            {sealData?.ville ? <div style={{ fontWeight: 700, color: DEEP }}>{sealData.ville}</div> : null}
            {sealData?.telephone ? <div>Tél. : {sealData.telephone}</div> : null}
            <div style={{ color: '#9CA3AF' }}>www.medisecours.com</div>
          </div>
        </div>

        {/* Bandeau identifiants */}
        <div style={{
          marginTop: '12px', background: PANEL, borderTop: `1px solid ${SOFT}`,
          fontSize: '8px', letterSpacing: '0.4px', color: '#475569', padding: '5px 10px',
          display: 'flex', justifyContent: 'space-between', gap: '12px',
        }}>
          <span><strong style={{ color: DEEP }}>{t('admin.pdfTemplate.reference')}</strong> {establishmentRef ?? 'MS-0000'}</span>
          <span>{sealData?.ville ? <>{sealData.ville} · </> : null}© MediSecours{signatureData ? <> · {signatureData.hashShort}</> : null}</span>
        </div>
        <div style={{ borderTop: `3px solid ${TEAL}`, marginTop: '8px' }} />
        <div style={{ borderTop: `1px solid ${SOFT}`, marginTop: '2px' }} />
      </div>

      {/* ═══════════ TITRE + RÉFÉRENCE ═══════════ */}
      <div style={{ padding: '18px 40px 0 40px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px' }}>
        <div>
          <p style={{ color: TEAL, fontSize: '8.5px', fontWeight: 700, letterSpacing: '2.2px', textTransform: 'uppercase', margin: 0 }}>Ordonnance médicale</p>
          <h2 style={{ color: DEEP, fontSize: '24px', fontWeight: 700, margin: '2px 0 0 0' }}>ORDONNANCE</h2>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ color: '#9CA3AF', fontSize: '7.5px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', margin: 0 }}>Référence</p>
          <p style={{ color: DEEP, fontSize: '13px', fontWeight: 700, margin: '1px 0 0 0' }}>{reference || '—'}</p>
          <p style={{ color: '#4B5563', fontSize: '8.5px', margin: '4px 0 0 0' }}>{sealData?.ville ?? ''}, {dateStr}</p>
        </div>
      </div>
      <div style={{ padding: '10px 40px 0 40px' }}>
        <div style={{ borderTop: '1.5px solid rgba(10,74,92,0.35)' }} />
      </div>

      {/* ═══════════ FICHE PATIENT ═══════════ */}
      <div style={{ padding: '12px 40px 0 40px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', border: `1px solid ${SOFT}`, borderRadius: '10px', fontSize: '11px' }}>
          <tbody>
            <tr>
              <td style={{ padding: '8px 12px', verticalAlign: 'bottom', borderBottom: '1px solid #EEF1F4' }}>
                <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.1px', textTransform: 'uppercase' }}>{t('admin.pdfTemplate.patientName')}</span><br />
                <span style={{ borderBottom: '1px solid #C9CDD3', display: 'inline-block', minWidth: '220px', fontSize: '13px', fontWeight: 600, paddingBottom: '3px' }}>{patient.prenom} {patient.nom}</span>
              </td>
              <td style={{ padding: '8px 12px', verticalAlign: 'bottom', width: '120px', borderBottom: '1px solid #EEF1F4' }}>
                <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.1px', textTransform: 'uppercase' }}>{t('admin.pdfTemplate.age')}</span><br />
                <span style={{ borderBottom: '1px solid #C9CDD3', display: 'block', fontSize: '13px', fontWeight: 600, paddingBottom: '3px', textAlign: 'center' }}>{patientAge != null ? t('admin.pdfTemplate.years', { count: patientAge }) : '—'}</span>
              </td>
              <td style={{ padding: '8px 12px', verticalAlign: 'bottom', width: '140px', borderBottom: '1px solid #EEF1F4' }}>
                <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.1px', textTransform: 'uppercase' }}>{t('admin.pdfTemplate.date')}</span><br />
                <span style={{ borderBottom: '1px solid #C9CDD3', display: 'block', fontSize: '12px', fontWeight: 600, paddingBottom: '3px', textAlign: 'center' }}>{dateStr}</span>
              </td>
            </tr>
            <tr>
              <td colSpan={2} style={{ padding: '8px 12px', verticalAlign: 'bottom' }}>
                <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.1px', textTransform: 'uppercase' }}>{t('admin.pdfTemplate.address')}</span><br />
                <span style={{ borderBottom: '1px solid #C9CDD3', display: 'block', fontSize: '11px', paddingBottom: '3px' }}>{patient.quartier || patient.adresse || '—'}</span>
              </td>
              <td style={{ padding: '8px 12px', verticalAlign: 'bottom' }}>
                <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.1px', textTransform: 'uppercase' }}>Prescripteur</span><br />
                <span style={{ borderBottom: '1px solid #C9CDD3', display: 'block', fontSize: '11px', fontWeight: 600, paddingBottom: '3px' }}>Dr {medecin?.prenom} {medecin?.nom}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p style={{ margin: '8px 0 0 0', fontSize: '9px', color: '#4B5563' }}>
          <span style={{ color: TEAL, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', fontSize: '8px' }}>Spécialité&nbsp;&nbsp;</span>
          <span style={{ fontWeight: 600, color: DEEP }}>{medecin?.specialite || t('admin.pdfTemplate.specialiteFallback')}</span>
          {medecin?.id ? <span style={{ color: '#9CA3AF' }}>&nbsp;&nbsp;·&nbsp;&nbsp;{t('admin.pdfTemplate.registrationNo', { id: `MS-${medecin.id.toString().padStart(6, '0')}` })}</span> : null}
        </p>
      </div>

      {/* ═══════════ CORPS : Rx + PRESCRIPTION ═══════════ */}
      <div style={{ display: 'flex', flex: 1, padding: '14px 40px 0 40px', gap: '16px', minHeight: 0 }}>
        <div style={{ width: '52px', flexShrink: 0 }}>
          <div style={{ width: '52px', borderRadius: '14px', background: PANEL, border: `1px solid ${SOFT}`, textAlign: 'center', padding: '16px 0' }}>
            <span style={{ color: TEAL, fontSize: '30px', fontWeight: 700, fontFamily: "Georgia, 'Times New Roman', serif" }}>Rx</span>
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {diagnostic ? (
            <div style={{ marginBottom: '12px' }}>
              <h3 style={{ color: TEAL, borderBottom: `1.5px solid ${SOFT}`, fontSize: '10px', fontWeight: 700, letterSpacing: '1.8px', textTransform: 'uppercase', paddingBottom: '3px', margin: '0 0 8px 0' }}>{t('admin.pdfTemplate.diagnostic')}</h3>
              <p style={{ color: '#1F2A37', fontSize: '12px', lineHeight: '1.7', whiteSpace: 'pre-wrap', margin: 0 }}>{diagnostic}</p>
            </div>
          ) : null}

          <div>
            <h3 style={{ color: TEAL, borderBottom: `1.5px solid ${SOFT}`, fontSize: '10px', fontWeight: 700, letterSpacing: '1.8px', textTransform: 'uppercase', paddingBottom: '3px', margin: '0 0 8px 0' }}>{t('admin.pdfTemplate.medicationsPrescribed')}</h3>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              {medicaments.map((med, idx) => (
                <li key={idx} style={{ display: 'flex', gap: '10px', padding: '6px 0', borderBottom: idx < medicaments.length - 1 ? '1px solid #EEF1F4' : 'none' }}>
                  <span style={{ width: '20px', height: '20px', borderRadius: '50%', background: TEAL, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontWeight: 700, flexShrink: 0, marginTop: '1px' }}>{idx + 1}</span>
                  <span>
                    <strong style={{ color: '#111827', fontSize: '12.5px' }}>{med.nom}</strong>
                    <span style={{ display: 'block', marginTop: '2px', fontSize: '10.5px', color: '#374151' }}>
                      {med.posologie ? <><span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', paddingRight: '6px' }}>{t('admin.pdfTemplate.posologie')}</span>{med.posologie}</> : null}
                      {med.duree ? <><span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', padding: '0 6px 0 14px' }}>{t('admin.pdfTemplate.duree')}</span>{med.duree}</> : null}
                    </span>
                  </span>
                </li>
              ))}
              {medicaments.length === 0 ? <li style={{ color: '#6B7280', fontSize: '11px' }}>—</li> : null}
            </ul>
          </div>

          {recommandations ? (
            <div style={{ marginTop: '12px' }}>
              <h3 style={{ color: TEAL, borderBottom: `1.5px solid ${SOFT}`, fontSize: '10px', fontWeight: 700, letterSpacing: '1.8px', textTransform: 'uppercase', paddingBottom: '3px', margin: '0 0 8px 0' }}>{t('admin.pdfTemplate.recommandations')}</h3>
              <p style={{ color: '#1F2A37', fontSize: '12px', lineHeight: '1.7', whiteSpace: 'pre-wrap', margin: 0 }}>{recommandations}</p>
            </div>
          ) : null}
        </div>
      </div>

      {/* ═══════════ CACHET + SIGNATURES ═══════════ */}
      <div style={{ padding: '0 40px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '24px' }}>
        <div style={{ textAlign: 'left' }}>
          {sealData?.cachetUrl ? (
            <img src={sealData.cachetUrl} alt="" style={{ maxHeight: '96px', maxWidth: '150px', display: 'block' }} />
          ) : (
            <div style={{
              display: 'inline-block', border: `1.6px dashed ${TEAL}`, borderRadius: '12px',
              padding: '8px 14px', transform: 'rotate(-2deg)', opacity: 0.9, color: DEEP,
              fontSize: '8.5px', fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', textAlign: 'center',
            }}>
              {t('admin.pdfTemplate.officialStamp')}
              <span style={{ display: 'block', fontSize: '10px', textTransform: 'none' }}>{etablissementNom}</span>
            </div>
          )}
          <div style={{ fontSize: '11px', fontWeight: 700, color: DEEP, marginTop: '6px' }}>{etablissementNom}</div>
          {sealData?.ville ? <div style={{ fontSize: '8px', color: '#6B7280' }}>{sealData.ville}</div> : null}
        </div>

        <div style={{ display: 'flex', gap: '28px', alignItems: 'flex-end' }}>
          <div style={{ textAlign: 'center' }}>
            {signatureData?.imageData ? <img src={signatureData.imageData} alt="" style={{ maxHeight: '52px', maxWidth: '170px', display: 'block', margin: '0 auto' }} /> : null}
            <div style={{ width: '170px', borderTop: '1px solid #1F2A37', margin: '4px auto 3px' }} />
            <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase' }}>{t('admin.pdfTemplate.signatureMedecin')}</span>
            <div style={{ color: '#111827', fontSize: '12px', fontWeight: 700, marginTop: '2px' }}>{doctorGrade}Dr. {medecin?.prenom} {medecin?.nom}</div>
            {signatureData ? <div style={{ color: '#9CA3AF', fontSize: '7.5px', marginTop: '3px' }}>{t('admin.pdfTemplate.electronicallySigned')} — SHA-256 {signatureData.hashShort}</div> : null}
          </div>
          {dirigeantSignature?.imageData ? (
            <div style={{ textAlign: 'center' }}>
              <img src={dirigeantSignature.imageData} alt="" style={{ maxHeight: '40px', maxWidth: '120px', display: 'block', margin: '0 auto' }} />
              <div style={{ width: '120px', borderTop: '1px solid #1F2A37', margin: '4px auto 3px' }} />
              <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase' }}>La Direction</span>
              <div style={{ color: '#111827', fontSize: '10px', fontWeight: 700, marginTop: '2px' }}>{sealData?.dirigeantNom}</div>
            </div>
          ) : null}
        </div>
      </div>

      {/* ═══════════ PIED DE PAGE ═══════════ */}
      <div style={{ marginTop: 'auto', background: DEEP, color: '#DDE6EF', padding: '12px 40px 10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '24px', fontSize: '8px', lineHeight: 1.5 }}>
          <div>
            <div style={{ fontSize: '7px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#8FB6CE' }}>Établissement</div>
            <div style={{ color: '#fff', fontWeight: 700 }}>{etablissementNom}</div>
            <div>{establishmentRef}{sealData?.dirigeantNom ? ` · Dir. ${sealData.dirigeantNom}` : ''}</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '7px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#8FB6CE' }}>Contact</div>
            {sealData?.telephone || medecin?.telephone ? <div style={{ color: '#fff', fontWeight: 700 }}>{sealData?.telephone || medecin?.telephone}</div> : null}
            {medecin?.email ? <div>{medecin.email}</div> : null}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '7px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#8FB6CE' }}>Référence</div>
            <div style={{ color: '#fff', fontWeight: 700 }}>{reference || '—'}</div>
            <div>{dateStr}</div>
          </div>
        </div>
        <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.25)', fontSize: '7px', color: '#B9CBD9', letterSpacing: '0.3px' }}>
          Document certifié numériquement par MediSecours{reference ? ` · Réf. ${reference}` : ''}. Contestation possible sur présentation de l’empreinte SHA-256 conservée au dossier.
        </div>
      </div>
    </div>
  )
}
