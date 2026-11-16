'use client'

/**
 * Gabarit officiel de l'acte émis au dossier (certificat médical, arrêt de
 * travail, attestation, compte rendu, ordonnance interne, autre).
 *
 * Miroir visuel de `templates/acte/pdf.html.twig` (papier à en-tête
 * établissement, fiche, encart de contenu, cachet + signature, pied de page
 * légal). Utilisé pour l'aperçu temps réel AVANT signature dans l'écran
 * d'émission : le soignant voit exactement le document qui sera scellé.
 */

import type { EstablishmentSeal } from '../../lib/documentSeals'

export type ActeKind =
  | 'ARRET_TRAVAIL'
  | 'CERTIFICAT_MEDICAL'
  | 'ATTESTATION'
  | 'COMPTE_RENDU'
  | 'ORDONNANCE_INTERNE'
  | 'AUTRE'

const KIND_STYLE: Record<ActeKind, { label: string; title: string; accent: string; deep: string; soft: string; panel: string }> = {
  CERTIFICAT_MEDICAL: { label: 'Certificat médical', title: 'CERTIFICAT MÉDICAL', accent: '#0A4A5C', deep: '#083A48', soft: '#BFE0DD', panel: '#F2FAF8' },
  ARRET_TRAVAIL: { label: 'Certificat', title: "CERTIFICAT D'ARRÊT DE TRAVAIL", accent: '#8A4B0F', deep: '#5C3207', soft: '#EFD9BE', panel: '#FBF4EA' },
  ATTESTATION: { label: 'Attestation', title: 'ATTESTATION', accent: '#334155', deep: '#0F2C52', soft: '#C9D6E4', panel: '#F1F5FA' },
  COMPTE_RENDU: { label: 'Compte rendu', title: 'COMPTE RENDU', accent: '#1E3A5F', deep: '#0F2C52', soft: '#C9D6E4', panel: '#F1F5FA' },
  ORDONNANCE_INTERNE: { label: 'Ordonnance', title: 'ORDONNANCE INTERNE', accent: '#0A4A5C', deep: '#083A48', soft: '#BFE0DD', panel: '#F2FAF8' },
  AUTRE: { label: 'Document médical', title: 'DOCUMENT MÉDICAL', accent: '#0F2C52', deep: '#0A1F38', soft: '#C9D6E4', panel: '#F1F5FA' },
}

const TYPE_LABELS: Record<string, string> = {
  hopital_general: 'Hôpital général',
  hopital_central: 'Hôpital central',
  hopital_regional: 'Hôpital régional',
  hopital_de_district: 'Hôpital de district',
  hopital: 'Hôpital',
  chu: 'Centre hospitalier universitaire',
  cma: "Centre médical d’arrondissement",
  dispensaire: 'Dispensaire',
  csi: 'Centre de santé intégré',
  clinique_privee: 'Clinique privée',
  polyclinique: 'Polyclinique',
  cabinet_medical: 'Cabinet médical',
  centre_de_sante: 'Centre de santé',
  pharmacie: 'Pharmacie',
  laboratoire: "Laboratoire d’analyses",
  centre_specialise: 'Centre spécialisé',
}

function monogram(name: string): string {
  return (
    name
      .split(/[\s\-']+/u)
      .map((word) => word.trim()[0]?.toUpperCase() ?? '')
      .filter(Boolean)
      .slice(0, 2)
      .join('') || 'MS'
  )
}

type Props = {
  kind: string
  /** Titre libre ; sinon le titre du kind est utilisé. */
  titre?: string
  contenu?: string
  reference?: string | null
  /** Date d'émission pré-formatée (locale fr). */
  date: string
  patientPrenom: string
  patientNom: string
  dossierNumero?: string | null
  signatairePrenom?: string | null
  signataireNom?: string | null
  signataireFonction?: string | null
  /** Signature manuscrite en cours (image data) - non scellée à ce stade. */
  signatureImage?: string | null
  seal?: EstablishmentSeal | null
  /** Libellés i18n du pied de page légal et du registre. */
  labels?: {
    officialDocument?: string
    verified?: string
    signature?: string
    stamp?: string
  }
}

export default function ActePDFTemplate({
  kind,
  titre,
  contenu = '',
  reference = null,
  date,
  patientPrenom,
  patientNom,
  dossierNumero = null,
  signatairePrenom,
  signataireNom,
  signataireFonction,
  signatureImage,
  seal,
  labels,
}: Props) {
  const k = KIND_STYLE[(kind as ActeKind) in KIND_STYLE ? (kind as ActeKind) : 'AUTRE'] ?? KIND_STYLE.AUTRE
  const etablissementNom = seal?.nom ?? 'MediSecours'
  const typeLabel = (seal?.type && TYPE_LABELS[seal.type]) || 'Établissement de santé'
  const DEEP = k.deep
  const ACCENT = k.accent
  const SOFT = k.soft
  const PANEL = k.panel
  const signataireFull = [signatairePrenom, signataireNom].filter(Boolean).join(' ').trim() || '-'

  return (
    <div
      id="acte-pdf-content"
      style={{
        width: '794px', minHeight: '1123px', background: '#fff', color: '#1F2A37',
        fontFamily: 'Helvetica, Arial, sans-serif', fontSize: '12px', lineHeight: 1.45,
        display: 'flex', flexDirection: 'column', position: 'relative',
      }}
    >
      {/* ══════════ EN-TÊTE ÉTABLISSEMENT ══════════ */}
      <div style={{ padding: '26px 40px 0 40px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          {seal?.logoUrl ? (
            <img src={seal.logoUrl} alt={`Logo ${etablissementNom}`} style={{ maxHeight: '58px', maxWidth: '118px', objectFit: 'contain' }} />
          ) : (
            <div style={{ width: '58px', height: '58px', borderRadius: '12px', background: ACCENT, color: '#fff', fontSize: '23px', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', letterSpacing: '1px', flexShrink: 0 }}>
              {monogram(etablissementNom)}
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: '17px', fontWeight: 700, color: DEEP, lineHeight: 1.15, margin: 0, letterSpacing: '-0.2px' }}>{etablissementNom}</p>
            <p style={{ margin: '3px 0 0 0', fontSize: '8.5px', fontWeight: 700, letterSpacing: '1.6px', textTransform: 'uppercase', color: '#6B7280' }}>
              {typeLabel}
            </p>
            {seal?.dirigeantNom ? (
              <p style={{ margin: '3px 0 0 0', fontSize: '9px', color: '#4B5563' }}>
                Direction : {seal.dirigeantNom}{seal.dirigeantGrade ? ` · ${seal.dirigeantGrade}` : ''}
              </p>
            ) : null}
          </div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '8.5px', lineHeight: 1.55, color: '#374151', flexShrink: 0, maxWidth: '46%' }}>
          <div style={{ fontWeight: 700, color: DEEP, fontSize: '9px' }}>{etablissementNom}</div>
          {seal?.adresse ? <div>{seal.adresse}</div> : null}
          {(seal?.quartier || seal?.ville || seal?.region) ? (
            <div>{[seal?.quartier, seal?.ville, seal?.region].filter(Boolean).join(', ')}</div>
          ) : null}
          {seal?.telephone ? <div>Tél. : {seal.telephone}</div> : null}
          {seal?.email ? <div>{seal.email}</div> : null}
          {seal?.siteWeb ? <div style={{ color: '#9CA3AF' }}>{seal.siteWeb}</div> : null}
        </div>
      </div>

      {/* ── Bandeau identifiants ── */}
      <div
        style={{
          marginTop: '10px', padding: '6px 40px 8px 40px', fontSize: '8px', letterSpacing: '0.4px',
          color: '#475569', background: PANEL, borderTop: `1px solid ${SOFT}`,
          display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap',
        }}
      >
        <span>
          <strong style={{ color: DEEP }}>Réf. étab.</strong> n° MS-{seal?.centreId ?? '0000'}
          {seal?.rccm ? <> &nbsp;·&nbsp; <strong style={{ color: DEEP }}>RCCM</strong> {seal.rccm}</> : null}
          {seal?.niu ? <> &nbsp;·&nbsp; <strong style={{ color: DEEP }}>NIU</strong> {seal.niu}</> : null}
          {seal?.agrement ? <> &nbsp;·&nbsp; <strong style={{ color: DEEP }}>Agrément</strong> {seal.agrement}</> : null}
        </span>
        <span>Document officiel MediSecours</span>
      </div>
      <div style={{ borderTop: `3px solid ${ACCENT}`, margin: '0 40px' }} />
      <div style={{ borderTop: `1px solid ${SOFT}`, margin: '2px 40px 0 40px' }} />

      {/* ══════════ TITRE + RÉFÉRENCE ══════════ */}
      <div style={{ padding: '20px 40px 0 40px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px' }}>
        <div>
          <p style={{ color: ACCENT, fontSize: '8.5px', fontWeight: 700, letterSpacing: '2.2px', textTransform: 'uppercase', margin: 0 }}>{k.label}</p>
          <h1 style={{ color: DEEP, fontSize: '21px', fontWeight: 700, margin: '2px 0 0 0', letterSpacing: '0.2px', lineHeight: 1.2 }}>
            {(titre ?? '').trim() || k.title}
          </h1>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <p style={{ color: '#9CA3AF', fontSize: '7.5px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', margin: 0 }}>Référence</p>
          <p style={{ color: DEEP, fontSize: '12px', fontWeight: 700, margin: '1px 0 0 0' }}>{reference ?? '-'}</p>
          <p style={{ color: '#4B5563', fontSize: '9px', margin: '4px 0 0 0' }}>{seal?.ville ?? 'Cameroun'}, le {date}</p>
        </div>
      </div>
      <div style={{ padding: '10px 40px 0 40px' }}>
        <div style={{ borderTop: '1.5px solid rgba(10,74,92,0.35)' }} />
      </div>

      {/* ══════════ FICHE ══════════ */}
      <div style={{ padding: '12px 40px 0 40px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', border: `1px solid ${SOFT}`, borderRadius: '10px', fontSize: '11px' }}>
          <tbody>
            <tr>
              <td style={{ padding: '8px 12px', verticalAlign: 'bottom', borderBottom: '1px solid #EEF1F4' }}>
                <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.1px', textTransform: 'uppercase' }}>Patient</span><br />
                <span style={{ borderBottom: '1px solid #C9CDD3', display: 'inline-block', minWidth: '200px', fontSize: '12.5px', fontWeight: 600, paddingBottom: '3px' }}>{patientPrenom} {patientNom}</span>
              </td>
              <td style={{ padding: '8px 12px', verticalAlign: 'bottom', width: '140px', borderBottom: '1px solid #EEF1F4' }}>
                <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.1px', textTransform: 'uppercase' }}>Date d’émission</span><br />
                <span style={{ borderBottom: '1px solid #C9CDD3', display: 'block', fontSize: '11.5px', fontWeight: 600, paddingBottom: '3px', textAlign: 'center' }}>{date}</span>
              </td>
              <td style={{ padding: '8px 12px', verticalAlign: 'bottom', width: '150px', borderBottom: '1px solid #EEF1F4' }}>
                <span style={{ color: '#6B7280', fontSize: '8px', fontWeight: 700, letterSpacing: '1.1px', textTransform: 'uppercase' }}>Dossier n°</span><br />
                <span style={{ borderBottom: '1px solid #C9CDD3', display: 'block', fontSize: '11.5px', fontWeight: 600, paddingBottom: '3px', textAlign: 'center' }}>{dossierNumero ?? '-'}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* ══════════ CONTENU ══════════ */}
      <div style={{ padding: '14px 40px 0 40px', flex: 1 }}>
        <p style={{ color: ACCENT, fontSize: '10px', fontWeight: 700, letterSpacing: '1.8px', textTransform: 'uppercase', borderBottom: `1.5px solid ${SOFT}`, paddingBottom: '4px', margin: '0 0 10px 0' }}>
          Contenu
        </p>
        <div
          style={{
            border: `1px solid ${SOFT}`, borderLeft: `3px solid ${ACCENT}`, borderRadius: '10px',
            background: '#ffffff', padding: '16px 18px', minHeight: '180px',
          }}
        >
          <p style={{ whiteSpace: 'pre-wrap', fontSize: '12px', lineHeight: 1.75, margin: 0, color: '#1F2A37' }}>
            {contenu.trim() || '-'}
          </p>
        </div>
        <p style={{ fontSize: '8.5px', color: '#6B7280', fontStyle: 'italic', margin: '8px 0 0 0' }}>
          Ce document a été établi par {etablissementNom} sur la base des éléments consignés au dossier du patient.
        </p>

        {/* ══════════ CACHET + SIGNATURE ══════════ */}
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '34px' }}>
          <tbody>
            <tr>
              <td style={{ width: '55%', verticalAlign: 'bottom' }}>
                {seal?.cachetUrl ? (
                  <img src={seal.cachetUrl} alt="Cachet de l’établissement" style={{ maxHeight: '96px', maxWidth: '150px' }} />
                ) : (
                  <div style={{ display: 'inline-block', border: `1.6px dashed ${ACCENT}`, borderRadius: '12px', padding: '10px 14px', transform: 'rotate(-2deg)', opacity: 0.9, color: DEEP, fontSize: '8.5px', fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', textAlign: 'center' }}>
                    {labels?.stamp ?? 'Cachet officiel'}<span style={{ display: 'block', fontSize: '10.5px', letterSpacing: '0.2px', textTransform: 'none', marginTop: '2px' }}>{etablissementNom}</span>{seal?.ville ? <span style={{ display: 'block', fontSize: '8.5px', marginTop: '1px' }}>{seal.ville}</span> : null}
                  </div>
                )}
                <p style={{ fontSize: '11px', fontWeight: 700, color: DEEP, margin: '6px 0 0 0' }}>{etablissementNom}</p>
                {seal?.ville ? <p style={{ fontSize: '8px', color: '#6B7280', margin: 0 }}>{seal.ville}</p> : null}
              </td>
              <td style={{ width: '45%', verticalAlign: 'bottom', textAlign: 'center' }}>
                {signatureImage ? <img src={signatureImage} alt="Signature" style={{ maxHeight: '52px', maxWidth: '190px', margin: '0 auto', display: 'block' }} /> : <div style={{ height: '52px' }} />}
                <div style={{ width: '190px', borderTop: '1px solid #1F2A37', margin: '4px auto 3px auto' }} />
                <p style={{ fontSize: '8px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#6B7280', margin: 0 }}>{labels?.signature ?? 'Signature du professionnel'}</p>
                <p style={{ fontSize: '12px', fontWeight: 700, color: '#111827', margin: '2px 0 0 0' }}>{signataireFull}</p>
                {signataireFonction ? <p style={{ fontSize: '9px', color: '#4B5563', margin: '1px 0 0 0' }}>{signataireFonction}</p> : null}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* ══════════ PIED DE PAGE ══════════ */}
      <div style={{ marginTop: 'auto', background: DEEP, color: '#DDE6EF', padding: '12px 40px 10px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <tbody>
            <tr>
              <td style={{ width: '36%', verticalAlign: 'middle', fontSize: '8px', lineHeight: 1.5 }}>
                <div style={{ fontSize: '7px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#8FB6CE' }}>Établissement</div>
                <div style={{ color: '#ffffff', fontWeight: 700 }}>{etablissementNom}</div>
                <div>MS-{seal?.centreId ?? '0000'}{seal?.dirigeantNom ? ` · Dir. ${seal.dirigeantNom}` : ''}</div>
              </td>
              <td style={{ width: '32%', verticalAlign: 'middle', textAlign: 'center', fontSize: '8px', lineHeight: 1.5 }}>
                <div style={{ fontSize: '7px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#8FB6CE' }}>Contact</div>
                {seal?.telephone ? <div style={{ color: '#ffffff', fontWeight: 700 }}>{seal.telephone}</div> : null}
                {seal?.email ? <div>{seal.email}</div> : null}
              </td>
              <td style={{ width: '32%', verticalAlign: 'middle', textAlign: 'right', fontSize: '8px', lineHeight: 1.5 }}>
                <div style={{ fontSize: '7px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#8FB6CE' }}>Localisation</div>
                {seal?.ville ? <div style={{ color: '#ffffff', fontWeight: 700 }}>{seal.ville}{seal?.region ? ` · ${seal.region}` : ''}</div> : null}
                {seal?.siteWeb ? <div>{seal.siteWeb}</div> : null}
              </td>
            </tr>
          </tbody>
        </table>
        <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px solid rgba(255,255,255,0.25)', fontSize: '7px', color: '#B9CBD9', letterSpacing: '0.3px' }}>
          Document certifié numériquement par MediSecours{reference ? ` · Réf. ${reference}` : ''}. Contestation possible sur présentation de cette référence et de votre pièce d’identité au secrétariat de l’établissement.
        </div>
      </div>
    </div>
  )
}
