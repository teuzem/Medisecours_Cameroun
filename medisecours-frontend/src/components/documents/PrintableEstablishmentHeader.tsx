'use client'

/**
 * En-tête officiel d'établissement pour les documents imprimables
 * (carnet de maternité, carnet vaccinal, procès-verbal, synthèses…).
 *
 * Mise sur la même ligne éditoriale que les PDF serveur
 * (templates/_document/letterhead.html.twig) : logo ou monogramme, identité
 * complète de l'établissement (nom, type, adresse complète, téléphone,
 * email, site web, direction), bandeau d'identifiants (Réf. MS-{id}, RCCM,
 * NIU, agrément, badge vérifié) et double filet. Styles inline pour
 * résister au contexte print des fiches `.print-carnet`.
 */
import { useDocumentSeals, type EstablishmentSeal } from '../../lib/documentSeals'

type Props = {
  /** Sceau à afficher ; sinon le premier sceau de l'utilisateur est utilisé. */
  seal?: EstablishmentSeal | null
  /** Surtitre (ex. « EPI Cameroun - MediSecours+ »). */
  overline?: string | null
  /** Référence du document (ex. cote, numéro de carnet). */
  reference?: string | null
  /** Lieu d'émission affiché à droite (ville). */
  lieu?: string | null
}

/** Libellés FR des types d'établissement (miroir des TYPE_LABELS serveur). */
const TYPE_LABELS: Record<string, string> = {
  hopital_general: 'Hôpital général',
  hopital_central: 'Hôpital central',
  hopital_regional: 'Hôpital régional',
  hopital_de_district: 'Hôpital de district',
  hopital: 'Hôpital',
  chu: "Centre hospitalier universitaire",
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
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')
  return letters || 'MS'
}

function addressLines(seal: EstablishmentSeal | null): Array<[string, string]> {
  const lines: Array<[string, string]> = []
  if (seal?.adresse) lines.push(['Adresse', seal.adresse])
  const locality = [seal?.quartier, seal?.ville].filter(Boolean).join(', ')
  if (locality) lines.push(['Localisation', locality + (seal?.region ? ` · ${seal.region}` : '')])
  if (seal?.telephone) lines.push(['Tél.', seal.telephone])
  if (seal?.email) lines.push(['Email', seal.email])
  if (seal?.siteWeb) lines.push(['Web', seal.siteWeb])
  return lines
}

export default function PrintableEstablishmentHeader({ seal: sealProp, overline, reference, lieu }: Props) {
  const { seaux } = useDocumentSeals(undefined)
  const seal = sealProp ?? seaux[0] ?? null
  const DEEP = '#0F2C52'
  const TEAL = '#0A4A5C'
  const SOFT = '#BFE0DD'
  const PANEL = '#F2FAF8'
  const nom = seal?.nom ?? 'MediSecours'
  const typeLabel = (seal?.type && TYPE_LABELS[seal.type]) || 'Établissement de santé'
  const verified = seal?.verificationStatut === 'VERIFIE'
  const publicP = seal?.statut === 'public'
  const contact = addressLines(seal)

  return (
    <div style={{ fontFamily: "Georgia, 'Times New Roman', serif", color: '#111827' }}>
      {/* ── Bloc identité ─────────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          {seal?.logoUrl || seal?.cachetUrl ? (
            <img
              src={seal.logoUrl ?? seal.cachetUrl ?? ''}
              alt={`Logo ${nom}`}
              style={{ maxHeight: '64px', maxWidth: '124px', objectFit: 'contain' }}
            />
          ) : (
            <div
              aria-hidden="true"
              style={{
                width: '58px', height: '58px', borderRadius: '12px', background: TEAL,
                color: '#fff', fontSize: '23px', fontWeight: 700, textAlign: 'center',
                lineHeight: '58px', fontFamily: "Georgia, 'Times New Roman', serif", flexShrink: 0,
              }}
            >
              {monogram(nom)}
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: '17px', fontWeight: 700, color: DEEP, lineHeight: 1.18, margin: 0 }}>{nom}</p>
            <p style={{ fontSize: '7.5px', fontWeight: 700, letterSpacing: '1.6px', textTransform: 'uppercase', color: '#6B7280', margin: '3px 0 0 0' }}>
              {typeLabel}{publicP ? ' public' : ''}
            </p>
            {seal?.dirigeantNom ? (
              <p style={{ fontSize: '8px', color: '#4B5563', margin: '3px 0 0 0' }}>
                Direction : {seal.dirigeantNom}{seal.dirigeantGrade ? ` · ${seal.dirigeantGrade}` : ''}
              </p>
            ) : null}
            {verified ? (
              <p style={{ fontSize: '7px', fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase', color: TEAL, margin: '3px 0 0 0' }}>
                ✓ Établissement vérifié MediSecours
              </p>
            ) : null}
          </div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '8px', lineHeight: 1.6, color: '#374151', flexShrink: 0, maxWidth: '46%' }}>
          <div style={{ fontWeight: 700, color: DEEP, fontSize: '9px' }}>{nom}</div>
          {contact.map(([label, value]) => (
            <div key={label}><span style={{ color: '#9CA3AF' }}>{label} :</span> {value}</div>
          ))}
        </div>
      </div>

      {/* ── Bandeau identifiants (Réf., RCCM, NIU, Agrément) ── */}
      <div
        style={{
          marginTop: '10px', padding: '5px 10px', fontSize: '7.5px', letterSpacing: '0.4px',
          color: '#475569', background: PANEL, borderTop: `1px solid ${SOFT}`,
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <span>
          <strong style={{ color: DEEP }}>Réf. étab.</strong> MS-{seal?.centreId ?? '0000'}
          {seal?.rccm ? <> &nbsp;·&nbsp; <strong style={{ color: DEEP }}>RCCM</strong> {seal.rccm}</> : null}
          {seal?.niu ? <> &nbsp;·&nbsp; <strong style={{ color: DEEP }}>NIU</strong> {seal.niu}</> : null}
          {seal?.agrement ? <> &nbsp;·&nbsp; <strong style={{ color: DEEP }}>Agrément</strong> {seal.agrement}</> : null}
        </span>
        <span>{lieu ?? seal?.ville ?? 'Cameroun'} · Document officiel MediSecours</span>
      </div>

      {/* ── Double filet ───────────────────────────────── */}
      <div style={{ borderTop: `3px solid ${TEAL}`, marginTop: '8px' }} />
      <div style={{ borderTop: `1px solid ${SOFT}`, marginTop: '2px', marginBottom: '10px' }} />

      {/* ── Surtitre + référence ───────────────────────── */}
      {overline || reference ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px', marginBottom: '10px' }}>
          {overline ? (
            <p style={{ fontSize: '8.5px', fontWeight: 700, letterSpacing: '2px', textTransform: 'uppercase', color: TEAL, margin: 0 }}>
              {overline}
            </p>
          ) : <span />}
          {reference ? (
            <p style={{ margin: 0, fontSize: '10px', color: '#4B5563' }}>
              <span style={{ fontSize: '7.5px', fontWeight: 700, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#9CA3AF', display: 'block', textAlign: 'right' }}>Référence</span>
              <strong style={{ color: DEEP }}>{reference}</strong>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Pied de page légal pour les documents imprimés (ligne commune).
 */
export function PrintableLegalFooter({ reference }: { reference?: string | null }) {
  return (
    <div
      style={{
        marginTop: '18px', borderTop: '1.5px solid #0F2C52', paddingTop: '6px',
        fontSize: '7px', color: '#6B7280', display: 'flex', justifyContent: 'space-between', gap: '24px',
      }}
    >
      <span>Document certifié numériquement par MediSecours{reference ? ` · Réf. ${reference}` : ''}.</span>
      <span>Empreinte conservée au dossier - vérifiable auprès du secrétariat de l’établissement.</span>
    </div>
  )
}
