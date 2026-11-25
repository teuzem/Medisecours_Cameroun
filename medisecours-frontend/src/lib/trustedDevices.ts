import api from '../api/axios'

export type TrustedDevice = {
  id: number
  label: string
  browser: string | null
  os: string | null
  deviceType: string | null
  city: string | null
  country: string | null
  createdAt: string
  lastSeenAt: string
  expiresAt: string
  active: boolean
  expired: boolean
}

export async function getTrustedDevices(): Promise<TrustedDevice[]> {
  const { data } = await api.get('/api/security/trusted-devices')
  return Array.isArray(data?.devices) ? data.devices : []
}

export async function trustCurrentDevice(password: string): Promise<void> {
  await api.post('/api/security/trusted-devices', { password })
}

export async function revokeTrustedDevice(id: number): Promise<void> {
  await api.delete(`/api/security/trusted-devices/${id}`)
}

export async function revokeAllTrustedDevices(): Promise<void> {
  await api.delete('/api/security/trusted-devices')
}
