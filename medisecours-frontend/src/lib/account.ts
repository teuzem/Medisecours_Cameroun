import api from '../api/axios'

export type AccountExport = Record<string, unknown> & {
  email?: string
  exportedAt?: string
}

export async function exportMyData(): Promise<void> {
  const response = await api.get('/api/account/export', { responseType: 'blob' })
  const blob = new Blob([response.data as BlobPart], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'medisecours-mes-donnees.json'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

async function postAction(path: string, password: string): Promise<void> {
  await api.post(`/api/account/${path}`, { password })
}

export function deactivateAccount(password: string): Promise<void> {
  return postAction('deactivate', password)
}

export function reactivateAccount(): Promise<void> {
  return api.post('/api/account/reactivate').then(() => undefined)
}

export function closeAccount(password: string): Promise<void> {
  return postAction('close', password)
}

export function requestAccountDeletion(password: string): Promise<void> {
  return postAction('delete-request', password)
}
