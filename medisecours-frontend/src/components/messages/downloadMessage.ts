'use client'

/** Téléchargement d'un média ou d'un lot entier zippé. */

import JSZip from 'jszip'
import api from '@/api/axios'
import type { ChatMessage } from '@/hooks/useMessaging'

type Item = { url: string; name: string }

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const clean = (name?: string) => (name || 'media').replace(/[^\w.\- ()àâçéèêëîïôûùüÿñæœ]/gi, '_').slice(0, 90)

export function messageItems(m: ChatMessage): Item[] {
  const gallery = m.payload?.gallery as Array<Record<string, unknown>> | undefined
  if (Array.isArray(gallery) && gallery.length) {
    return gallery.map((im, i) => ({
      url: String(im.url ?? ''),
      name: clean(String(im.name ?? `image-${i + 1}`)),
    })).filter((x) => x.url)
  }
  const url = m.media?.contentUrl ?? m.media?.['@id']
  if (!url) return []
  return [{ url, name: clean(m.media?.originalName ?? m.contenu ?? m.typeMessage) }]
}

export async function downloadMessage(m: ChatMessage): Promise<void> {
  const items = messageItems(m)
  if (!items.length) throw new Error('Aucun média')
  if (items.length === 1) {
    const res = await api.get(items[0].url, { responseType: 'blob' })
    save(new Blob([res.data]), items[0].name)
    return
  }
  const zip = new JSZip()
  for (const item of items) {
    const res = await api.get(item.url, { responseType: 'blob' })
    const bytes = new Uint8Array(await (res.data as Blob).arrayBuffer())
    zip.file(item.name, bytes)
  }
  const blob = await zip.generateAsync({ type: 'blob' })
  save(blob, `medisecours-${m.id}-${items.length}-fichiers.zip`)
}
