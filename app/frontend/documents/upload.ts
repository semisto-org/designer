import { useCallback, useRef, useState } from 'react'
import { t } from '@/lib/i18n'
import { trackWrite, writeOutcome } from '@/lib/saveStatus'
import { formatMegabytes } from '@/map/photos/format'
import { reportUploadFailure } from '@/documents/uploadFailure'
import { partsEndpoint } from '@/documents/parts'
import { sendInParts } from '@/drone/upload'
import { api, ApiError } from '@/lib/api'
import type { DocumentLimits, MapDocumentData } from '@/types/documents'

export type DocumentUpload = {
  key: string
  name: string
  status: 'uploading' | 'error'
  progress: number
  message?: string
}

/** Why a file is refused before sending it, or null. Same rule as MapDocument: any type, up to a size. */
export function documentRejection(file: File, limits: DocumentLimits): string | null {
  if (file.size > limits.maxBytes) return t('documents.errors.too_large', { name: file.name, max: formatMegabytes(limits.maxBytes).replace(' Mo', '') })
  return null
}

export const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

// pdf.js reads the whole file into memory to draw its first page: above this,
// a tablet's tab could run out of it. The server draws the thumbnail instead
// (MapDocumentThumbnailJob).
const THUMBNAIL_MAX_BYTES = 100 * 1024 * 1024

/** The first page of a PDF as a small JPEG, drawn here while the server's comes. */
export async function pdfThumbnail(file: File): Promise<Blob | null> {
  if (file.size > THUMBNAIL_MAX_BYTES) return null
  try {
    const { openPdf } = await import('@/map/plan_images/pdf')
    const pdf = await openPdf(file)
    const page = await pdf.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: 480 / Math.max(base.width, base.height) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: context, viewport }).promise
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8))
    void pdf.loadingTask.destroy()
    return blob
  } catch {
    // A protected or broken PDF just has no thumbnail.
    return null
  }
}

/** How long a send may go without any progress before it is given up. */
export const STALL_MS = 90_000
const READ_CHECK_MS = 20_000

/**
 * Whether the browser can read the file it was given. A file still in the
 * cloud (Drive, OneDrive, iCloud… not downloaded on this computer), moved
 * or deleted since it was picked can't be read: Firefox then sends nothing
 * and waits forever. Reading its first byte tells at once.
 */
export async function fileReadable(file: File): Promise<boolean> {
  if (file.size === 0) return true
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      file.slice(0, 1).arrayBuffer().then(() => true),
      new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), READ_CHECK_MS) }),
    ])
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

function csrfToken(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? ''
}

/**
 * A 2xx is a saved document only if it says so: a redirect (to the sign-in
 * page, say) is followed by the browser and also ends in a 200, whose HTML
 * body is no document at all.
 */
export function isSavedDocument(body: unknown): body is MapDocumentData {
  return typeof body === 'object' && body !== null && typeof (body as { id?: unknown }).id === 'number'
}

function send(endpoint: string, form: FormData, file: File, onProgress: (percent: number) => void): Promise<MapDocumentData> {
  return sendForm(endpoint, form, file, onProgress, isSavedDocument)
}

/**
 * Sends a form carrying a file, with its progress, and resolves with the
 * answer when `saved` recognises it (any other 2xx saved nothing).
 */
export function sendForm<T>(endpoint: string, form: FormData, file: File, onProgress: (percent: number) => void, saved: (body: unknown) => body is T): Promise<T> {
  // Counted by the editor header's « Enregistré » until the file has arrived.
  const finish = trackWrite()
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', endpoint)
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.setRequestHeader('X-CSRF-Token', csrfToken())
    // No progress at all for STALL_MS: the file is not going out (or the
    // connection is dead). Give up, so the row says so and the next file goes.
    let stalled = false
    let watchdog = setTimeout(() => { stalled = true; xhr.abort() }, STALL_MS)
    const alive = () => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => { stalled = true; xhr.abort() }, STALL_MS)
    }
    xhr.upload.onprogress = (event) => {
      alive()
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onloadend = () => clearTimeout(watchdog)
    const lost = (reason: 'network' | 'stalled') => {
      finish('lost')
      reportUploadFailure({ endpoint, file, status: 0, reason })
      reject(new Error(t(reason === 'stalled' ? 'documents.errors.upload_stalled' : 'documents.errors.upload_failed', { name: file.name })))
    }
    xhr.onerror = () => lost('network')
    xhr.onabort = () => lost(stalled ? 'stalled' : 'network')
    xhr.onload = () => {
      let body: Record<string, unknown> = {}
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        // Not JSON (proxy error page, sign-in page after a redirect): the status says the rest.
      }
      const ok = xhr.status >= 200 && xhr.status < 300 && saved(body)
      // A 2xx that is not a document saved nothing: the header must not say « Enregistré ».
      finish(ok ? 'ok' : xhr.status >= 300 ? writeOutcome(xhr.status) : 'lost')
      if (ok) return resolve(body as T)
      const redirected = xhr.responseURL !== '' && new URL(xhr.responseURL).pathname !== new URL(endpoint, window.location.href).pathname
      reportUploadFailure({ endpoint, file, status: xhr.status, reason: redirected ? 'redirected' : xhr.status < 300 ? 'not_a_document' : 'refused', code: typeof body.code === 'string' ? body.code : undefined })
      reject(new Error(typeof body.message === 'string' ? body.message : t('documents.errors.upload_failed')))
    }
    xhr.send(form)
  })
}

type PartsState = { status: 'processing' | 'done' | 'failed'; document?: MapDocumentData; message?: string }

/** How often, and how long, to ask whether the parts became a document. */
const PREPARE_POLL_MS = 2000
const PREPARE_WAIT_MS = 10 * 60 * 1000
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Sends a heavy document in parts to `base` (a map's document_uploads),
 * then waits while the server puts them together and makes the document.
 * Resolves with it, or null when it is still being prepared after a while
 * (it will show up in the library on its own). With `documentId`, the file
 * is a new version of that document, and `form` carries `version[…]`.
 */
export async function sendDocumentInParts(
  base: string, file: File, form: FormData, onProgress: (percent: number) => void, documentId?: number,
): Promise<MapDocumentData | null> {
  // Counted by the header's « Enregistré » from the announce to the last part.
  const finish = trackWrite()
  try {
    const { upload } = await api<{ upload: { id: number; partsUrl: string; partSize: number; partCount: number } }>(base, {
      method: 'POST',
      body: {
        file: { filename: file.name, byte_size: file.size, content_type: file.type || 'application/octet-stream' },
        ...(documentId ? { document_id: documentId } : {}),
      },
    })
    // The last few percent are for putting the parts together.
    const checksum = await sendInParts(file, upload, { onProgress: ({ sent, total }) => onProgress(Math.round((sent / total) * 95)) })
    form.append('checksum', checksum)
    let state = await api<PartsState>(`${base}/${upload.id}/complete`, { method: 'POST', body: form })
    const deadline = Date.now() + PREPARE_WAIT_MS
    while (state.status === 'processing') {
      if (Date.now() > deadline) {
        finish('ok')
        return null
      }
      await pause(PREPARE_POLL_MS)
      state = await api<PartsState>(`${base}/${upload.id}`)
    }
    finish(state.status === 'done' ? 'ok' : 'rejected')
    if (state.status === 'done' && state.document) return state.document
    throw new ApiError(422, { message: state.message ?? t('documents.errors.upload_failed') })
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 0
    finish(error instanceof ApiError && status < 500 ? 'rejected' : 'lost')
    const message = error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : null
    if (!message) reportUploadFailure({ endpoint: base, file, status, reason: status ? 'refused' : 'network' })
    throw new Error(message ?? t('documents.errors.upload_failed'))
  }
}

/**
 * Sends files to a documents endpoint (the map's, or the project sheet's
 * private link), one after the other, with their progress. Each saved
 * document goes to `onSaved`.
 */
export function useDocumentUploads(endpoint: string, limits: DocumentLimits, onSaved: (doc: MapDocumentData) => void) {
  const [uploads, setUploads] = useState<DocumentUpload[]>([])
  const queue = useRef(Promise.resolve())

  const patch = (key: string, changes: Partial<DocumentUpload>) =>
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...changes } : u)))

  const add = useCallback((files: FileList | File[] | null, fields: Record<string, string | string[]> = {}) => {
    Array.from(files ?? []).forEach((file) => {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`
      const rejected = documentRejection(file, limits)
      setUploads((list) => [...list, { key, name: file.name, status: rejected ? 'error' : 'uploading', progress: 0, message: rejected ?? undefined }])
      if (rejected) return
      queue.current = queue.current.then(async () => {
        if (!(await fileReadable(file))) {
          reportUploadFailure({ endpoint, file, status: 0, reason: 'unreadable' })
          patch(key, { status: 'error', message: t('documents.errors.unreadable', { name: file.name }) })
          return
        }
        const parts = partsEndpoint(endpoint, file.size)
        const form = new FormData()
        if (!parts) form.append('document[file]', file)
        Object.entries(fields).forEach(([name, value]) => {
          if (Array.isArray(value)) value.forEach((v) => form.append(`document[${name}][]`, v))
          else form.append(`document[${name}]`, value)
        })
        if (isPdf(file)) {
          const thumb = await pdfThumbnail(file)
          if (thumb) form.append('document[thumbnail]', thumb, 'apercu.jpg')
        }
        try {
          const onProgress = (progress: number) => patch(key, { progress })
          const saved = parts ? await sendDocumentInParts(parts, file, form, onProgress) : await send(endpoint, form, file, onProgress)
          if (!saved) return patch(key, { status: 'error', progress: 100, message: t('documents.errors.still_preparing', { name: file.name }) })
          setUploads((list) => list.filter((u) => u.key !== key))
          onSaved(saved)
        } catch (error) {
          patch(key, { status: 'error', message: (error as Error).message })
        }
      })
    })
  }, [endpoint, limits, onSaved])

  const dismiss = (key: string) => setUploads((list) => list.filter((u) => u.key !== key))
  return { uploads, add, dismiss }
}
