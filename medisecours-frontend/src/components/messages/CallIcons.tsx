'use client'

/** Icônes d'appel fidèles à WhatsApp (SVG inline, sans lucide sur les surfaces d'appel). */

type IconProps = {
  size?: number
  color?: string
  className?: string
  style?: React.CSSProperties
}

const HANDSET = 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z'

export function WhatsAppPhoneIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} className={className} style={style} aria-hidden="true">
      <path d={HANDSET} />
    </svg>
  )
}

export function WhatsAppPhoneDownIcon(props: IconProps) {
  return <WhatsAppPhoneIcon {...props} style={{ transform: 'rotate(135deg)', ...(props.style ?? {}) }} />
}

/**
 * Combiné + flèche de direction fidèle à WhatsApp :
 * - entrant / manqué : flèche EN HAUT À GAUCHE pointant vers le bas-gauche
 *   (elle « arrive » vers vous), combiné en bas à droite ;
 * - sortant : flèche EN HAUT À DROITE pointant vers le haut-droite (elle
 *   « part » de vous), combiné en bas à gauche.
 */
function DirectionalPhone({ size = 20, color = 'currentColor', className, style, direction }: IconProps & { direction: 'IN' | 'OUT' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true" data-direction={direction}>
      {direction === 'IN' ? (
        <>
          {/* Combiné large en bas à droite : il domine l’icône, bien lisible. */}
          <g transform="translate(4.6,4.6) scale(0.8)"><path d={HANDSET} fill={color} /></g>
          {/* Flèche entrante : sa tête ENTRE AU MILIEU du combiné (pas au-dessus
              ni à l’extérieur), trait épais, pointe vers le bas-gauche. */}
          <g stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8.4 9v4.2h4.2" />
            <path d="M12.6 8.6 8.4 12.8" />
          </g>
        </>
      ) : (
        <>
          <g transform="translate(-0.6,4.6) scale(0.8)"><path d={HANDSET} fill={color} /></g>
          {/* Flèche sortante : sa tête entre au milieu du combiné par la droite,
              pointe vers le haut-droite. */}
          <g stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15.6 14.8v-4.2h-4.2" />
            <path d="M11.4 15.2 15.6 11" />
          </g>
        </>
      )}
    </svg>
  )
}

export function WhatsAppPhoneIncomingIcon(props: IconProps) {
  return <DirectionalPhone {...props} direction="IN" />
}
export function WhatsAppPhoneOutgoingIcon(props: IconProps) {
  return <DirectionalPhone {...props} direction="OUT" />
}
export function WhatsAppPhoneMissedIcon({ color = '#e11d48', ...props }: IconProps) {
  return <DirectionalPhone {...props} color={color} direction="IN" />
}

export function WhatsAppVideoIcon({ size = 24, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden="true">
      <rect x="2" y="6" width="13" height="12" rx="2.5" />
      <path d="M15 10.2l7-3.7v11l-7-3.7" fill={color} stroke="none" />
    </svg>
  )
}

export function WhatsAppVideoOffIcon({ size = 24, color = 'currentColor', className, style }: IconProps) {
  return (
    <span style={{ position: 'relative', display: 'inline-flex', ...style }} className={className}>
      <WhatsAppVideoIcon size={size} color={color} />
      <span style={{ position: 'absolute', left: -2, right: -2, top: '52%', height: 2, background: color, transform: 'rotate(-38deg)', borderRadius: 2 }} />
    </span>
  )
}

export function WhatsAppPhonePlusIcon({ size = 26, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
      <g transform="translate(-1.6,1.6) scale(0.84)"><path d={HANDSET} fill={color} /></g>
      <g stroke={color} strokeWidth="2.1" strokeLinecap="round">
        <path d="M18.6 3.2v5.2M16 5.8h5.2" />
      </g>
    </svg>
  )
}

export function WhatsAppMicIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden="true">
      <rect x="9" y="2.5" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
    </svg>
  )
}

export function WhatsAppMicOffIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <span style={{ position: 'relative', display: 'inline-flex', ...style }} className={className}>
      <WhatsAppMicIcon size={size} color={color} />
      <span style={{ position: 'absolute', left: -2, right: -2, top: '52%', height: 2, background: color, transform: 'rotate(-38deg)', borderRadius: 2 }} />
    </span>
  )
}

export function WhatsAppSpeakerIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden="true">
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill={color} stroke="none" />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.8a7.4 7.4 0 0 1 0 10.4" />
    </svg>
  )
}

export function WhatsAppFlipCameraIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.3-5.6" />
      <path d="M20.5 3.5v4h-4" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

/** Menu « ⋮ » WhatsApp : trois points verticaux, pleins, bien ronds. */
export function WhatsAppMoreDotsIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} className={className} style={style} aria-hidden="true">
      <circle cx="12" cy="5" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="12" cy="19" r="1.8" />
    </svg>
  )
}

/** Poignée de réordonnancement « = » : deux lignes horizontales égales. */
export function WhatsAppReorderHandleIcon({ size = 20, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" className={className} style={style} aria-hidden="true">
      <path d="M5 9.5h14M5 14.5h14" />
    </svg>
  )
}

/** Partage d’écran / présentation : moniteur avec flèche vers le haut. */
export function WhatsAppMonitorIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden="true">
      <rect x="2.5" y="4.5" width="19" height="12.5" rx="1.8" />
      <path d="M8.5 20.5h7M12 17v3.5" />
      <path d="M12 13.5V8.2M9.7 10.4 12 8.1l2.3 2.3" />
    </svg>
  )
}

/** Main levée (interaction d’appel, façon Google Meet / WhatsApp). */
export function WhatsAppRaiseHandIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden="true">
      <path d="M8.2 11.5V5.4a1.3 1.3 0 0 1 2.6 0v5" />
      <path d="M10.8 10V3.9a1.3 1.3 0 0 1 2.6 0V10" />
      <path d="M13.4 10.2V5.2a1.3 1.3 0 0 1 2.6 0v6.3" />
      <path d="M16 8.6a1.3 1.3 0 0 1 2.6 0v5.1c0 3.6-2.5 6.6-6.2 6.6-2.4 0-4.2-1-5.5-2.7l-2.5-3.4a1.4 1.4 0 0 1 2.2-1.7l1.6 1.9" />
    </svg>
  )
}

/** Visage souriant des réactions d’appel (même dessin que le chat). */
export function WhatsAppSmileIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
      <circle cx="12" cy="12" r="8.6" stroke={color} strokeWidth="1.8" />
      <path d="M8.4 13.8c.8 1.5 2.1 2.3 3.6 2.3s2.8-.8 3.6-2.3" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="8.8" cy="9.4" r="1.1" fill={color} />
      <circle cx="15.2" cy="9.4" r="1.1" fill={color} />
    </svg>
  )
}

export function WhatsAppAddParticipantIcon({ size = 22, color = 'currentColor', className, style }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden="true">
      <circle cx="9.5" cy="8" r="3.4" />
      <path d="M3.5 20c.8-3.2 3.1-5 6-5 1.5 0 2.9.5 4 1.4" />
      <path d="M18.5 13v6M15.5 16h6" />
    </svg>
  )
}
