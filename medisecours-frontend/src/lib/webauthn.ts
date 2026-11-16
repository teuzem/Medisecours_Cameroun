/**
 * Conversions base64url et appels WebAuthn (navigator.credentials) pour les
 * passkeys. Aucun polyfill : les navigateurs sans WebAuthn sont détectés en amont.
 */

export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlToBuffer(value: string): ArrayBuffer {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), '=')
  const binary = atob(padded.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes.buffer
}

export function isWebAuthnSupported(): boolean {
  return typeof window !== 'undefined'
    && typeof window.PublicKeyCredential === 'function'
    && Boolean(navigator.credentials?.create)
    && Boolean(navigator.credentials?.get)
}

type RegistrationOptionsJSON = {
  challenge: string
  rp: { name: string; id: string }
  user: { id: string; name: string; displayName: string }
  pubKeyCredParams: { type: string; alg: number }[]
  timeout?: number
  attestation?: string
  excludeCredentials?: { type: string; id: string; transports?: string[] }[]
  authenticatorSelection?: Record<string, unknown>
}

export async function registerPasskey(options: RegistrationOptionsJSON): Promise<Record<string, unknown>> {
  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: base64UrlToBuffer(options.challenge),
    rp: { name: options.rp.name, id: options.rp.id },
    user: {
      id: base64UrlToBuffer(options.user.id),
      name: options.user.name,
      displayName: options.user.displayName,
    },
    pubKeyCredParams: options.pubKeyCredParams.map((param) => ({ type: param.type as PublicKeyCredentialType, alg: param.alg })),
    timeout: options.timeout ?? 60000,
    attestation: (options.attestation as AttestationConveyancePreference) ?? 'none',
    excludeCredentials: (options.excludeCredentials ?? []).map((credential) => ({
      type: credential.type as PublicKeyCredentialType,
      id: base64UrlToBuffer(credential.id),
      transports: credential.transports as AuthenticatorTransport[] | undefined,
    })),
    authenticatorSelection: options.authenticatorSelection as AuthenticatorSelectionCriteria | undefined,
  }

  const credential = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null
  if (!credential) {
    throw new Error('Aucune clé d\'accès n\'a été créée.')
  }

  const response = credential.response as AuthenticatorAttestationResponse
  const transports = typeof response.getTransports === 'function' ? response.getTransports() : []

  return {
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    type: credential.type,
    response: {
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      attestationObject: bufferToBase64Url(response.attestationObject),
      transports,
    },
    transports,
  }
}

type AuthenticationOptionsJSON = {
  challenge: string
  rpId?: string
  timeout?: number
  userVerification?: string
  allowCredentials?: { type: string; id: string; transports?: string[] }[]
}

export async function authenticateWithPasskey(options: AuthenticationOptionsJSON): Promise<Record<string, unknown>> {
  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToBuffer(options.challenge),
    rpId: options.rpId,
    timeout: options.timeout ?? 60000,
    userVerification: (options.userVerification as UserVerificationRequirement) ?? 'required',
    allowCredentials: (options.allowCredentials ?? []).map((credential) => ({
      type: credential.type as PublicKeyCredentialType,
      id: base64UrlToBuffer(credential.id),
      transports: credential.transports as AuthenticatorTransport[] | undefined,
    })),
  }

  const credential = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null
  if (!credential) {
    throw new Error('Aucune clé d\'accès n\'a été utilisée.')
  }

  const response = credential.response as AuthenticatorAssertionResponse

  return {
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    type: credential.type,
    response: {
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      authenticatorData: bufferToBase64Url(response.authenticatorData),
      signature: bufferToBase64Url(response.signature),
      userHandle: response.userHandle ? bufferToBase64Url(response.userHandle) : null,
    },
  }
}
