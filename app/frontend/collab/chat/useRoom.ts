import { useCallback, useEffect, useRef, useState } from 'react'
import { confirmAction } from '@/components/ui/confirm'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { cable } from '@/lib/cable'
import { t } from '@/lib/i18n'
import type { ChatLevel, CommentData, ThreadData } from '@/types/collab'
import type { ChatDraft } from './ChatComposer'
import { placeMessage, removeMessage } from './threads'

/** A conversation: a map's discussion, its client channel (`id` is the map's too), or a channel of a team. */
export type RoomRef = { type: 'map' | 'client' | 'channel'; id: number }

/** Showing, a discussion asks again this often, in case the live connection missed a message. */
const CATCH_UP_EVERY = 20_000
/** Coming back to the window asks at once, but never twice in a row. */
const CATCH_UP_GAP = 3_000

type Broadcast = { type: 'upsert' | 'delete'; id: number }

function endpoints({ type, id }: RoomRef) {
  if (type === 'client') return { base: `/maps/${id}/client_messages`, about: {}, cable: { channel: 'ClientChatChannel', map_id: id } }
  return type === 'map'
    ? { base: `/maps/${id}/comments`, about: { commentable_type: 'Map', commentable_id: id }, cable: { channel: 'MapChatChannel', map_id: id } }
    : { base: `/channels/${id}/messages`, about: {}, cable: { channel: 'TeamChannelChannel', channel_id: id } }
}

/** A new message as the API takes it: JSON, or a form when it is spoken. */
function messageBody(comment: Record<string, unknown>, voice: Blob | undefined) {
  if (!voice) return { comment }
  const form = new FormData()
  for (const [key, value] of Object.entries(comment)) {
    if (Array.isArray(value)) value.forEach((item) => form.append(`comment[${key}][]`, String(item)))
    else if (value != null) form.append(`comment[${key}]`, String(value))
  }
  form.append('comment[voice]', voice, 'voice')
  return form
}

/**
 * One conversation, live: loaded the first time it shows (`open`), kept
 * connected while mounted, marked read only when someone can see it. A map's
 * discussion and a team's channel answer the same way.
 */
export function useRoom(room: RoomRef, { enabled = true, open, me, onError, onArrived, onChanged }: {
  enabled?: boolean
  /** It shows: load it, and mark what arrives as read. */
  open: boolean
  me: number | null
  onError: (message: string) => void
  /** Someone else wrote while it was hidden. */
  onArrived?: () => void
  /** Something moved (a message, or what I have read): lists that count messages reload. */
  onChanged?: () => void
}) {
  const { type, id } = room
  const [thread, setThread] = useState<ThreadData | null>(null)
  const [failed, setFailed] = useState(false)
  const [offline, setOffline] = useState(false)
  const [busy, setBusy] = useState(false)
  const loaded = useRef(false)
  const threadRef = useRef(thread)
  threadRef.current = thread
  const openRef = useRef(open)
  openRef.current = open
  const callbacks = useRef({ onError, onArrived, onChanged })
  callbacks.current = { onError, onArrived, onChanged }
  const base = endpoints(room).base

  // Read only when someone can see it: a tab left open with the discussion
  // showing must not swallow the messages (they would never ring nor be
  // e-mailed, Chris's to Michael on 2026-11-03). Hidden, the tab waits and
  // marks them read when it shows again.
  const pendingRead = useRef(false)
  const markRead = useCallback(() => {
    if (document.visibilityState !== 'visible') {
      pendingRead.current = true
      return
    }
    pendingRead.current = false
    const { base, about } = endpoints({ type, id })
    void api(`${base}/read`, { method: 'POST', body: about }).then(() => callbacks.current.onChanged?.()).catch(() => undefined)
  }, [type, id])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && pendingRead.current && openRef.current) markRead()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [markRead])

  // Opening it marks it read, unless the tab is hidden: it is then read when it shows.
  const load = useCallback(async () => {
    const { base, about } = endpoints({ type, id })
    const hidden = document.visibilityState !== 'visible' || !openRef.current
    const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(about).map(([k, v]) => [k, String(v)])), ...(hidden ? { peek: '1' } : {}) })
    try {
      const data = await api<ThreadData>(`${base}?${query}`)
      if (hidden) pendingRead.current = true
      setThread(data)
      loaded.current = true
      setFailed(false)
      callbacks.current.onChanged?.()
    } catch {
      setFailed(true)
    }
  }, [type, id])

  useEffect(() => {
    if (!enabled || !open) return
    if (!loaded.current) void load()
    else markRead()
  }, [enabled, open, load, markRead])

  // A live connection can look fine and still miss a message (a sleeping
  // computer, a frozen tab, a cut): while the discussion shows, and each time
  // the person comes back to it, it quietly asks for what it does not have.
  const live = enabled && open
  useEffect(() => {
    if (!live) return
    const { base, about } = endpoints({ type, id })
    const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(about).map(([k, v]) => [k, String(v)])), peek: '1' })
    let gone = false
    let asked = Date.now()
    const catchUp = async () => {
      const before = threadRef.current
      if (!before || document.visibilityState !== 'visible' || Date.now() - asked < CATCH_UP_GAP) return
      asked = Date.now()
      const data = await api<ThreadData>(`${base}?${query}`).catch(() => null)
      // Something moved meanwhile (a message just sent): this answer is older.
      if (gone || !data || threadRef.current !== before) return
      if (JSON.stringify(data.comments) === JSON.stringify(before.comments)) return
      setThread({ ...before, comments: data.comments })
      const known = new Set(before.comments.map((comment) => comment.id))
      if (data.comments.some((comment) => !known.has(comment.id) && comment.author.id !== me)) markRead()
      else callbacks.current.onChanged?.()
    }
    const back = () => void catchUp()
    const timer = window.setInterval(back, CATCH_UP_EVERY)
    window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', back)
    return () => {
      gone = true
      window.clearInterval(timer)
      window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [live, type, id, me, markRead])

  // Live: told which message changed, each tab reads it with its own rights.
  useEffect(() => {
    if (!enabled) return
    const { base, cable: params } = endpoints({ type, id })
    const subscription = cable().subscriptions.create(params, {
      connected: () => {
        setOffline(false)
        // Back after a cut: catch up on what was said meanwhile.
        if (loaded.current) void load()
      },
      disconnected: () => setOffline(true),
      received: (message: Broadcast) => {
        if (message.type === 'delete') {
          setThread((current) => current && { ...current, comments: removeMessage(current.comments, message.id) })
          callbacks.current.onChanged?.()
          return
        }
        void api<CommentData>(`${base}/${message.id}`).then((comment) => {
          let added = false
          setThread((current) => {
            if (!current) return current
            added = !current.comments.some((c) => c.id === comment.id)
            return { ...current, comments: placeMessage(current.comments, comment) }
          })
          if (comment.author.id === me) return
          if (openRef.current) markRead()
          else if (added || !loaded.current) callbacks.current.onArrived?.()
        }).catch(() => undefined)
      },
    })
    return () => { subscription.unsubscribe() }
  }, [enabled, type, id, me, load, markRead])

  const fail = (error: unknown) => callbacks.current.onError(error instanceof ApiError ? error.message : t('collab.network_error'))
  const replace = (updated: CommentData) =>
    setThread((current) => current && { ...current, comments: current.comments.map((c) => (c.id === updated.id ? updated : c)) })

  return {
    thread, failed, offline, busy,

    /** `parentId`: the message it answers, in its thread. */
    async post(draft: ChatDraft, parentId?: number) {
      setBusy(true)
      try {
        const comment = await api<CommentData>(base, {
          method: 'POST',
          body: messageBody({ ...endpoints(room).about, body: draft.body, ...(parentId ? { parent_id: parentId } : {}), ...(type === 'map' ? { feature_ids: draft.featureIds } : {}), ...(type === 'channel' ? {} : { lng: draft.location?.[0], lat: draft.location?.[1], map_photo_id: draft.photoId, map_document_id: draft.documentId }) }, draft.voice),
        })
        setThread((current) => current && { ...current, comments: placeMessage(current.comments, comment) })
        callbacks.current.onChanged?.()
      } catch (error) {
        fail(error)
        throw error
      } finally {
        setBusy(false)
      }
    },

    /** Saves an edited message; false when the server refused it. */
    async save(comment: CommentData, draft: ChatDraft): Promise<boolean> {
      setBusy(true)
      try {
        replace(await api<CommentData>(`${base}/${comment.id}`, { method: 'PATCH', body: { comment: { body: draft.body, ...(type === 'map' ? { feature_ids: draft.featureIds } : {}) } } }))
        return true
      } catch (error) {
        fail(error)
        return false
      } finally {
        setBusy(false)
      }
    },

    async remove(comment: CommentData) {
      if (!(await confirmAction({ title: t('collab.chat.confirm_delete'), confirmLabel: t('common.delete'), tone: 'danger' }))) return
      try {
        await api(`${base}/${comment.id}`, { method: 'DELETE' })
        // Answered in a thread, it leaves its place behind.
        const left = threadRef.current?.comments.some((c) => c.parentId === comment.id) ? await api<CommentData>(`${base}/${comment.id}`).catch(() => null) : null
        setThread((current) => current && { ...current, comments: left ? placeMessage(current.comments, left) : removeMessage(current.comments, comment.id) })
        callbacks.current.onChanged?.()
      } catch (error) {
        fail(error)
      }
    },

    async applaud(comment: CommentData) {
      try {
        replace(await api<CommentData>(`${base}/${comment.id}/applause`, { method: comment.applause.mine ? 'DELETE' : 'POST' }))
      } catch (error) {
        fail(error)
      }
    },

    /** « À voir sur place »: the message becomes a task of its map. */
    async checkOnSite(comment: CommentData) {
      try {
        replace(await api<CommentData>(`${base}/${comment.id}/field_check`, { method: 'POST' }))
        toast(t('messages.field.added'), { tone: 'success' })
        callbacks.current.onChanged?.()
      } catch (error) {
        fail(error)
      }
    },

    async changeLevel(level: ChatLevel) {
      try {
        const result = await api<{ level: ChatLevel; subscribed: boolean }>(`${base}/subscribe`, { method: 'PATCH', body: { ...endpoints(room).about, level } })
        setThread((current) => current && { ...current, level: result.level, subscribed: result.subscribed })
        toast(t('collab.chat.notify.saved', { level: t(`collab.chat.notify.${result.level}`) }), { tone: 'success' })
      } catch (error) {
        fail(error)
      }
    },

    reload: load,
  }
}

export type Room = ReturnType<typeof useRoom>
