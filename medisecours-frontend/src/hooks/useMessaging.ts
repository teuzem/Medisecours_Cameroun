'use client'

/**
 * Hook métier de la messagerie de santé. Centralise les appels API, les clés
 * SWR, l'envoi optimiste avec uuid et les réconciliations. Les pages et les
 * composants UI n'ont qu'à consommer ce hook.
 */

import { useCallback, useMemo } from 'react'
import useSWR, { mutate as mutateGlobal } from 'swr'
import api from '@/api/axios'
import { fetcher } from '@/lib/fetcher'
import { UNREAD_MESSAGES_KEY } from '@/lib/keys'

export const CONVERSATIONS_KEY = '/api/messaging/conversations'
// Endpoint filtré côté serveur : l'ancien listing ApiPlatform ne masquait ni
// les suppressions « pour moi » ni les messages éphémères expirés.
export const messagesKey = (conversationId: number | string) =>
  `/api/messaging/conversations/${conversationId}/messages?page=1&itemsPerPage=100`

export type MessageType = 'TEXTE' | 'VOIX' | 'IMAGE' | 'VIDEO' | 'FICHIER' | 'LOCALISATION' | 'CONTACT' | 'INTERACTIF' | 'APPEL' | 'SYSTEME' | 'SONDAGE' | 'STICKER'

export interface ChatMessage {
  id: number
  uuid?: string | null
  contenu: string | null
  statut: 'ENVOYE' | 'LIVRE' | 'LU' | 'PLANIFIE'
  typeMessage: MessageType
  dureeVoix?: number | null
  payload?: Record<string, unknown> | null
  createdAt: string
  modifieAt?: string | null
  estModifie?: boolean
  pineAt?: string | null
  pinUntil?: string | null
  reactionSummary?: Array<{ emoji: string; count: number }>
  supprimePourTousAt?: string | null
  vuUniqueAt?: string | null
  planifiePour?: string | null
  messageParent?: {
    id: number; contenu: string | null; expediteur?: string; expediteurId?: string | null; expediteurPhotoProfil?: string | null; telephone?: string | null
    /** Cible précise dans un album (réponse depuis la visionneuse galerie). */
    replyTarget?: { index: number; kind: 'image' | 'video' | 'audio'; thumb?: string } | null
  } | null
  expediteur: { id: string; nom?: string | null; prenom?: string | null; photoProfil?: string | null; telephone?: string | null }
  media?: {
    '@id'?: string
    contentUrl?: string
    originalName?: string
    mimeType?: string
    size?: number
    pages?: number | null
  } | null
  _sending?: boolean
  _failed?: boolean
}

export interface ChatConversation {
  id: number
  type?: string
  nonLues?: number
  shareUrl?: string | null
  estEpingle?: boolean
  titre?: string | null
  etiquette?: string | null
  contexteLabel?: string
  groupIcon?: string | null
  groupDescription?: string | null
  approvalRequired?: boolean
  membersCanEditSettings?: boolean
  membersCanSend?: boolean
  membersCanAddMembers?: boolean
  linkInviteEnabled?: boolean
  shareHistoryNewMembers?: boolean
  communityId?: number | null
  createdAt?: string
  myRole?: 'MEMBRE' | 'MODERATEUR' | 'OBSERVATEUR' | null
  /** Réglage « les membres peuvent envoyer » (false = canal d'annonces). */
  membersCanSend?: boolean
  approvalRequired?: boolean
  membersCanAddMembers?: boolean
  linkInviteEnabled?: boolean
  shareHistoryNewMembers?: boolean
  pendingCount?: number
  estMuet?: boolean
  estVerrouillee?: boolean
  hiddenAt?: string | null
  ephemeralSeconds?: number | null
  archiveAt?: string | null
  updatedAt?: string
  etablissement?: { id: number; nom: string } | null
  participants: Array<{
    id: string
    nom?: string | null
    prenom?: string | null
    telephone?: string | null
    specialite?: string | null
    etablissementNom?: string | null
    photoProfil?: string | null
    type?: string
    role?: string
    memberTag?: string | null
    joinedAt?: string
    estEnLigne?: boolean
    dernierePresence?: string | null
  }>
  dernierMessage?: ChatMessage | null
}

function newUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export function useMessaging(activeConversationId?: number | null) {
  const { data: conversations, mutate: mutateConversations } = useSWR<any>(CONVERSATIONS_KEY, fetcher, {
    // Filet de sécurité temps réel : si le WebSocket est indisponible, la
    // liste se resynchronise seule sans rechargement de page.
    refreshInterval: 20_000,
  })
  const { data: messagesData, mutate: mutateMessages } = useSWR<any>(
    activeConversationId ? messagesKey(activeConversationId) : null,
    fetcher,
    { refreshInterval: 15_000 },
  )

  const conversationList = useMemo<ChatConversation[]>(() => {
    const raw = conversations
    const arr = Array.isArray(raw) ? raw : (raw?.items ?? raw?.['hydra:member'] ?? raw?.member ?? [])
    return arr as ChatConversation[]
  }, [conversations])

  const messages = useMemo<ChatMessage[]>(() => {
    const raw = messagesData
    const arr = Array.isArray(raw) ? raw : (raw?.['hydra:member'] ?? raw?.member ?? [])
    return (arr as ChatMessage[]).slice().reverse()
  }, [messagesData])

  /** Retrouve ou crée une conversation à partir d'un contexte de soin. */
  const openForContext = useCallback(async (type: string, context: Record<string, unknown>) => {
    const response = await api.post('/api/conversations/for-context', { type, ...context })
    await mutateConversations()
    return response.data.conversation as ChatConversation
  }, [mutateConversations])

  /** Envoie un message avec un uuid client, puis réconcilie la réponse serveur. */
  const sendMessage = useCallback(async (
    conversationId: number,
    contenu: string,
    options: { typeMessage?: MessageType; media?: string; dureeVoix?: number; payload?: Record<string, unknown>; messageParent?: number; planifiePour?: string | Date | null } = {},
  ) => {
    const uuid = newUuid()
    const temp: ChatMessage = {
      id: -Date.now(),
      uuid,
      contenu,
      statut: 'ENVOYE',
      typeMessage: options.typeMessage ?? 'TEXTE',
      dureeVoix: options.dureeVoix,
      payload: options.payload,
      createdAt: new Date().toISOString(),
      planifiePour: options.planifiePour ? (options.planifiePour instanceof Date ? options.planifiePour.toISOString() : options.planifiePour) : null,
      expediteur: { id: 'me' },
      _sending: true,
    }
    const key = messagesKey(conversationId)
    await mutateGlobal(key, (current: any) => {
      const arr = Array.isArray(current) ? current : (current?.['hydra:member'] ?? current?.member ?? [])
      // Le cache serveur est en ordre décroissant (plus récent en premier) et
      // l'affichage l'inverse : le nouveau message optimiste va donc en tête
      // du tableau pour apparaître en bas de la discussion, comme WhatsApp.
      return { 'hydra:member': [temp, ...arr], 'hydra:totalItems': arr.length + 1 }
    }, { revalidate: false })

    try {
      const body: Record<string, unknown> = {
        uuid,
        contenu,
        conversation: `/api/conversations/${conversationId}`,
        typeMessage: options.typeMessage ?? 'TEXTE',
      }
      if (options.media) body.media = options.media
      if (options.dureeVoix) body.dureeVoix = options.dureeVoix
      if (options.payload) body.payload = options.payload
      if (options.planifiePour) body.planifiePour = options.planifiePour instanceof Date ? options.planifiePour.toISOString() : options.planifiePour
      if (options.messageParent) body.messageParent = `/api/messages/${options.messageParent}`

      const response = await api.post('/api/messages', body)
      const saved = response.data as ChatMessage
      await mutateGlobal(key, (current: any) => {
        const arr = Array.isArray(current) ? current : (current?.['hydra:member'] ?? current?.member ?? [])
        return {
          'hydra:member': arr.map((m: ChatMessage) => (m.uuid === uuid ? saved : m)),
          'hydra:totalItems': arr.length,
        }
      }, { revalidate: false })
      // Revalidation complète : si le cache était incomplet (envoi avant la
      // fin du chargement), la liste repart de l'état serveur cohérent.
      void mutateGlobal(key)
      await mutateConversations()
      await mutateGlobal(UNREAD_MESSAGES_KEY)
      return saved
    } catch (error) {
      await mutateGlobal(key, (current: any) => {
        const arr = Array.isArray(current) ? current : (current?.['hydra:member'] ?? current?.member ?? [])
        return {
          'hydra:member': arr.map((m: ChatMessage) => (m.uuid === uuid ? { ...m, _sending: false, _failed: true } : m)),
          'hydra:totalItems': arr.length,
        }
      }, { revalidate: false })
      throw error
    }
  }, [mutateConversations])

  const markAsRead = useCallback(async (conversationId: number, lastMessageId?: number) => {
    await api.patch(`/api/conversations/${conversationId}/read`, lastMessageId ? { lastReadMessageId: lastMessageId } : {})
    await mutateGlobal(UNREAD_MESSAGES_KEY)
    await mutateConversations()
  }, [mutateConversations])

  const react = useCallback(async (messageId: number, emoji: string) => {
    const response = await api.post(`/api/messages/${messageId}/react`, { emoji })
    if (activeConversationId) await mutateGlobal(messagesKey(activeConversationId))
    return response.data
  }, [activeConversationId])

  const pinMessage = useCallback(async (messageId: number, duree: '24h' | '7j' | 'always') => {
    const response = await api.post(`/api/messages/${messageId}/pin`, { duree })
    if (activeConversationId) await mutateGlobal(messagesKey(activeConversationId))
    return response.data
  }, [activeConversationId])

  const unpinMessage = useCallback(async (messageId: number) => {
    const response = await api.delete(`/api/messages/${messageId}/pin`)
    if (activeConversationId) await mutateGlobal(messagesKey(activeConversationId))
    return response.data
  }, [activeConversationId])

  const edit = useCallback(async (messageId: number, contenu: string) => {
    const response = await api.patch(`/api/messages/${messageId}`, { contenu })
    if (activeConversationId) await mutateGlobal(messagesKey(activeConversationId))
    return response.data
  }, [activeConversationId])

  const remove = useCallback(async (messageId: number, mode: 'pour_moi' | 'pour_tous' = 'pour_moi') => {
    await api.delete(`/api/messages/${messageId}?mode=${mode}`)
    if (activeConversationId) await mutateGlobal(messagesKey(activeConversationId))
  }, [activeConversationId])

  const sendTyping = useCallback(async (conversationId: number, isTyping: boolean) => {
    try {
      await api.post(`/api/conversations/${conversationId}/typing`, { isTyping })
    } catch {
      // Le typing est un signalement best-effort.
    }
  }, [])

  const uploadMedia = useCallback(async (file: File) => {
    const data = new FormData()
    data.append('file', file)
    const response = await api.post('/api/messages/media/upload', data, { timeout: 300000 })
    return response.data as { '@id': string; contentUrl: string; originalName: string; mimeType: string; size: number; pages?: number | null }
  }, [])

  /** Retire UNE image d’un album (payload.gallery raccourci) : le message
   *  reste, les autres images restent, leurs étoiles sont réindexées. */
  const removeGalleryItem = useCallback(async (messageId: number, index: number) => {
    const response = await api.delete(`/api/messages/${messageId}/gallery/${index}`)
    if (activeConversationId) await mutateGlobal(messagesKey(activeConversationId))
    return response.data as { ok: boolean; remaining: number }
  }, [activeConversationId])

  /** Remplace le fichier d’un message document par une version annotée (même message). */
  const replaceDocument = useCallback(async (messageId: number, file: File) => {
    const data = new FormData()
    data.append('file', file)
    const response = await api.post(`/api/messages/${messageId}/document/replace`, data, { timeout: 300000 })
    if (activeConversationId) await mutateGlobal(messagesKey(activeConversationId))
    return response.data as {
      ok: boolean
      id: number
      media?: { '@id'?: string; contentUrl?: string | null; originalName?: string | null; mimeType?: string | null; size?: number | null; pages?: number | null } | null
      mimeType?: string
      size?: number
      pages?: number | null
      modifieAt?: string
    }
  }, [activeConversationId])

  /** Envoie un bloc de jusqu'à 20 images dans un seul message galerie. */
  const sendGallery = useCallback(async (
    conversationId: number,
    photos: Array<{ file: File; name: string; size: number; edit?: Record<string, unknown>; poster?: string; duration?: number; width?: number; height?: number }>,
    caption: string,
    viewOnce = false,
    scheduledFor: Date | null = null,
  ) => {
    // Vue unique : une seule image, jamais une galerie.
    if (viewOnce && photos.length === 1) {
      const photo = photos[0]
      const up = await uploadMedia(photo.file)
      const response = await sendMessage(conversationId, caption || photo.name, {
        typeMessage: 'IMAGE',
        media: up['@id'],
        payload: { viewOnce: true, mimeType: up.mimeType, size: photo.size, edit: photo.edit ?? null },
        planifiePour: scheduledFor,
      })
      return response
    }
    const images: Array<Record<string, unknown>> = []
    for (const photo of photos) {
      const up = await uploadMedia(photo.file)
      images.push({
        url: up.contentUrl,
        name: photo.name,
        size: photo.size,
        mimeType: up.mimeType,
        edit: photo.edit ?? null,
        ...(photo.poster ? { poster: photo.poster } : {}),
        ...(photo.duration ? { duration: photo.duration } : {}),
        ...(photo.width ? { width: photo.width } : {}),
        ...(photo.height ? { height: photo.height } : {}),
      })
    }
    const uuidValue = newUuid()
    const response = await api.post('/api/messages', {
      uuid: uuidValue,
      contenu: caption || '',
      conversation: `/api/conversations/${conversationId}`,
      typeMessage: 'IMAGE',
      payload: { gallery: images },
      ...(scheduledFor ? { planifiePour: scheduledFor.toISOString() } : {}),
    })
    if (activeConversationId) await mutateGlobal(messagesKey(conversationId))
    return response.data as ChatMessage
  }, [activeConversationId, uploadMedia, sendMessage])

  const search = useCallback(async (q: string, conversationId?: number) => {
    const params = new URLSearchParams({ q })
    if (conversationId) params.set('conversation', String(conversationId))
    const response = await api.get(`/api/messages/search?${params}`)
    return response.data.items as ChatMessage[]
  }, [])

  /** Vote sur un sondage, avec bascule, retrait et réponses multiples. */
  const votePoll = useCallback(async (messageId: number, option: number | number[]) => {
    const response = await api.post(`/api/messages/${messageId}/poll/vote`, { option })
    if (activeConversationId) await mutateGlobal(messagesKey(activeConversationId))
    return response.data
  }, [activeConversationId])

  const resultsPoll = useCallback(async (messageId: number) => {
    const response = await api.get(`/api/messages/${messageId}/poll/results`)
    return response.data
  }, [])

  const createContact = useCallback(async (data: { prenom: string; nom: string; username?: string; telephone?: string; email?: string; pays?: string }) => {
    const response = await api.post('/api/messaging/contacts', data)
    await mutateGlobal(CONVERSATIONS_KEY)
    return response.data
  }, [])

  const frequentContacts = useCallback(async () => {
    const response = await api.get('/api/messaging/frequent-contacts')
    return response.data.items as any[]
  }, [])

  const createCommunity = useCallback(async (titre: string, all = false, centre?: number) => {
    const response = await api.post('/api/messaging/communities', { titre, all, centre })
    await mutateGlobal(CONVERSATIONS_KEY)
    return response.data.conversation
  }, [])

  const createBroadcast = useCallback(async (titre: string, userIds?: string[]) => {
    const response = await api.post('/api/messaging/broadcasts', { titre, userIds })
    await mutateGlobal(CONVERSATIONS_KEY)
    return response.data.conversation
  }, [])

  /** Annuaire des médias, documents et liens de toutes les conversations. */
  const mediaLibrary = useCallback(async () => {
    const response = await api.get('/api/messaging/media-library')
    return response.data as {
      medias: any[]
      documents: any[]
      links: any[]
      counts: { medias: number; documents: number; links: number }
    }
  }, [])

  const votersPoll = useCallback(async (messageId: number) => {
    const response = await api.get(`/api/messages/${messageId}/poll/voters`)
    return response.data
  }, [])

  /** Rejoint un groupe via un lien de partage. */
  const joinGroup = useCallback(async (token: string) => {
    const response = await api.post('/api/messaging/groups/join', { token })
    await mutateGlobal(CONVERSATIONS_KEY)
    return response.data
  }, [])

  /** Quitte un groupe ou une communauté (l'administration est transférée si besoin). */
  const leaveGroup = useCallback(async (groupId: number): Promise<boolean> => {
    try {
      await api.post(`/api/messaging/groups/${groupId}/leave`)
      await mutateGlobal(CONVERSATIONS_KEY)
      return true
    } catch {
      return false
    }
  }, [])

  /** Transfert d'un message vers une autre conversation autorisée. */
  const forward = useCallback(async (messageId: number, targetConversationId: number) => {
    const original = messages.find((m) => m.id === messageId)
    if (!original) throw new Error('Message introuvable.')
    const options: { typeMessage?: MessageType; media?: string; dureeVoix?: number; payload?: Record<string, unknown> } = {
      typeMessage: original.typeMessage,
      payload: original.payload ?? undefined,
      dureeVoix: original.dureeVoix ?? undefined,
    }
    if (original.media?.['@id']) options.media = original.media['@id']
    return sendMessage(targetConversationId, original.contenu ?? '', options)
  }, [messages, sendMessage])

  return {
    conversations: conversationList,
    messages,
    sendMessage,
    openForContext,
    markAsRead,
    react,
    pinMessage,
    unpinMessage,
    edit,
    remove,
    sendTyping,
    uploadMedia,
    replaceDocument,
    removeGalleryItem,
    sendGallery,
    search,
    votePoll,
    resultsPoll,
    mediaLibrary,
    createContact,
    frequentContacts,
    createCommunity,
    createBroadcast,
    votersPoll,
    joinGroup,
    leaveGroup,
    forward,
    refresh: () => { mutateConversations(); if (activeConversationId) mutateGlobal(messagesKey(activeConversationId)) },
    mutateMessages,
  }
}
