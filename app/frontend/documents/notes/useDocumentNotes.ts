import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import type { CommentData, Mentionable } from '@/types/collab'
import type { DocumentNote, NoteDraft, NotesPayload } from './types'

/** Reads `?note=ID` once, for the document the address opens, then forgets it. */
function takeNoteParam(): number | null {
  if (typeof window === 'undefined') return null
  const url = new URL(window.location.href)
  const id = Number(url.searchParams.get('note')) || null
  if (id) {
    url.searchParams.delete('note')
    window.history.replaceState(window.history.state, '', url)
  }
  return id
}

let pendingNote = takeNoteParam()

export type DocumentNotes = ReturnType<typeof useDocumentNotes>

/**
 * The notes pinned on one document (« Commenter »): loaded when the document
 * opens, written and answered here, read again every half minute while it
 * stays open so a teammate's note shows up. `focus` asks the pages to bring
 * a note into view.
 */
export function useDocumentNotes(mapId: number | null, documentId: number | null) {
  const base = mapId && documentId ? `/maps/${mapId}/documents/${documentId}/annotations` : null
  const [notes, setNotes] = useState<DocumentNote[]>([])
  const [members, setMembers] = useState<Mentionable[]>([])
  const [notified, setNotified] = useState<string[]>([])
  const [loaded, setLoaded] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [draft, setDraft] = useState<NoteDraft | null>(null)
  const [showResolved, setShowResolved] = useState(false)
  const [focus, setFocus] = useState<{ id: number; at: number } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!base) return
    try {
      const data = await api<NotesPayload>(base)
      setNotes(data.annotations)
      setMembers(data.members)
      setNotified(data.notified)
      setLoaded(true)
      return data.annotations
    } catch {
      setLoaded(true)
      return null
    }
  }, [base])

  useEffect(() => {
    setNotes([])
    setLoaded(false)
    setSelectedId(null)
    setDrawing(false)
    setDraft(null)
    if (!base) return
    void load().then((list) => {
      const wanted = pendingNote
      pendingNote = null
      const note = wanted && list?.find((n) => n.id === wanted)
      if (note) {
        if (note.resolvedAt) setShowResolved(true)
        setSelectedId(note.id)
        setFocus({ id: note.id, at: Date.now() })
      }
    })
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 30_000)
    return () => window.clearInterval(timer)
  }, [base, load])

  const replace = (note: DocumentNote) => setNotes((list) => list.map((n) => (n.id === note.id ? note : n)))

  async function create(body: string) {
    if (!base || !draft) return
    setBusy(true)
    try {
      const note = await api<DocumentNote>(base, { method: 'POST', body: { annotation: { ...draft, body } } })
      setNotes((list) => [...list, note].sort((a, b) => a.page - b.page || a.rect.y - b.rect.y || a.id - b.id))
      setDraft(null)
      setSelectedId(note.id)
    } catch (error) {
      toast((error as Error).message, { tone: 'error' })
      throw error
    } finally {
      setBusy(false)
    }
  }

  async function reply(note: DocumentNote, body: string) {
    if (!mapId) return
    setBusy(true)
    try {
      const comment = await api<CommentData>(`/maps/${mapId}/comments`, {
        method: 'POST', body: { comment: { body, commentable_type: 'DocumentAnnotation', commentable_id: note.id } },
      })
      replace({ ...note, replies: note.replies + 1, comments: [...(note.comments ?? []), comment] })
    } catch (error) {
      toast((error as Error).message, { tone: 'error' })
      throw error
    } finally {
      setBusy(false)
    }
  }

  async function resolve(note: DocumentNote, resolved: boolean) {
    if (!base) return
    try {
      replace(await api<DocumentNote>(`${base}/${note.id}`, { method: 'PATCH', body: { annotation: { resolved } } }))
      if (resolved && !showResolved) setSelectedId(null)
    } catch (error) {
      toast((error as Error).message, { tone: 'error' })
    }
  }

  async function remove(note: DocumentNote) {
    if (!base) return
    try {
      await api(`${base}/${note.id}`, { method: 'DELETE' })
      setNotes((list) => list.filter((n) => n.id !== note.id))
      if (selectedId === note.id) setSelectedId(null)
    } catch (error) {
      toast((error as Error).message, { tone: 'error' })
    }
  }

  function select(id: number | null, scroll = false) {
    setSelectedId(id)
    if (id && scroll) setFocus({ id, at: Date.now() })
  }

  function startDrawing() {
    setDraft(null)
    setSelectedId(null)
    setDrawing(true)
  }

  function cancel() {
    setDrawing(false)
    setDraft(null)
  }

  function drawn(next: NoteDraft) {
    setDrawing(false)
    setDraft(next)
  }

  const visible = showResolved ? notes : notes.filter((n) => !n.resolvedAt)
  // Each note keeps its number among all the document's notes, in reading order.
  const numbers = new Map(notes.map((n, i) => [n.id, i + 1]))
  const open = notes.filter((n) => !n.resolvedAt).length

  return {
    enabled: !!base, loaded, notes, visible, numbers, open, members, notified, busy,
    selectedId, drawing, draft, showResolved, focus,
    setShowResolved, select, startDrawing, cancel, drawn, create, reply, resolve, remove, reload: load,
  }
}
