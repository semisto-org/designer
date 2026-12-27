import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import type { ClientPageData, ClientPageMessage, ClientPageMessages } from './types'

/** The page has no account, so no live connection: it asks again while someone looks at it. */
const EVERY_MS = 15_000

export type ClientDraft = { body: string; location: [number, number] | null; file: File | null; replyTo: number | null; voice?: Blob }

/** The client's side of the conversation: its messages kept fresh, told read once before their eyes, and sending. */
export function useConversation(initial: ClientPageData) {
  const { path } = initial
  const [data, setData] = useState<ClientPageMessages>(initial)
  const newest = data.messages.reduce((id, message) => Math.max(id, message.id), 0)

  const refresh = useCallback(() => {
    if (document.visibilityState !== 'visible') return
    void api<ClientPageMessages>(`${path}/messages`).then(setData).catch(() => undefined)
  }, [path])

  useEffect(() => {
    const timer = window.setInterval(refresh, EVERY_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refresh])

  // Read when it is seen: a tab in the background waits until it shows.
  const told = useRef(-1)
  useEffect(() => {
    const tell = () => {
      if (document.visibilityState !== 'visible' || told.current === newest) return
      told.current = newest
      void api(`${path}/read`, { method: 'POST' }).catch(() => { told.current = -1 })
    }
    tell()
    document.addEventListener('visibilitychange', tell)
    return () => document.removeEventListener('visibilitychange', tell)
  }, [path, newest])

  const send = useCallback(async ({ body, location, file, replyTo, voice }: ClientDraft) => {
    const form = new FormData()
    form.set('message[body]', body)
    if (location) {
      form.set('message[lng]', String(location[0]))
      form.set('message[lat]', String(location[1]))
    }
    if (file) form.set('message[file]', file)
    if (replyTo) form.set('message[parent_id]', String(replyTo))
    if (voice) form.set('message[voice]', voice, 'voice')
    const sent = await api<ClientPageMessage>(`${path}/messages`, { method: 'POST', body: form })
    setData((current) => (current.messages.some((message) => message.id === sent.id) ? current : { ...current, messages: [...current.messages, sent] }))
  }, [path])

  return { ...data, send }
}
