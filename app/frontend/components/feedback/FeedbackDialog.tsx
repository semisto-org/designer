import { usePage } from '@inertiajs/react'
import { Camera, Paperclip, PencilLine, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Textarea } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { mapIdFromPath } from '@/components/feedback/openFeedback'
import { browserContext, capturePage, flatten, type Capture, type Rect, type Stroke } from '@/components/feedback/capture'
import { ScreenshotAnnotator } from '@/components/feedback/ScreenshotAnnotator'
import { ChosenFiles, FILE_LIMIT, FILE_MAX_MB, FILES_MAX_MB } from '@/components/feedback/FeedbackFiles'
import type { SharedProps } from '@/types'

const MESSAGE_LIMIT = 4000
const MB = 1024 * 1024
// What the file picker offers; the server checks the bytes either way.
const FILE_ACCEPT = 'image/*,video/*,audio/*,.pdf,.txt,.csv,.md,.rtf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.zip,.json,.geojson,.gpx,.kml,.kmz,.heic,.heif'
const PREVIEWABLE = /^image\/(jpeg|png|webp|gif)$/

type Chosen = { file: File; url: string | null }

/**
 * « Un retour ? »: a few words to Semisto, from any page. The page (and its
 * map) goes with them, so nobody has to ask « tu étais où ? », and, if the
 * person wants, a screenshot they crop and circle with a pencil
 * (ScreenshotAnnotator) to show what they mean, and any other files they
 * want to join (photos from the garden, a video, a PDF…), picked, dropped
 * on the dialog or pasted. Saved by the server
 * (FeedbacksController); while a replay is recording, a copy goes to Sentry
 * next to it.
 */
export function FeedbackDialog({ open, draft = null, onClose }: {
  open: boolean
  /** The first words, written by the screen that asks; never over what the person has already typed. */
  draft?: string | null
  onClose: () => void
}) {
  const { url, props } = usePage()
  const { sessionReplay } = props as unknown as SharedProps
  const [message, setMessage] = useState('')
  const [wantsCall, setWantsCall] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const path = url.split('?')[0]
  const form = useRef<HTMLFormElement>(null)
  // The screenshot: the raw capture, how it is cropped and drawn on, and the image that will be sent.
  const [capture, setCapture] = useState<Capture | null>(null)
  const [crop, setCrop] = useState<Rect | null>(null)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [annotating, setAnnotating] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [captureFailed, setCaptureFailed] = useState(false)
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null)
  // Other files the person joins, in the order they chose them.
  const [files, setFiles] = useState<Chosen[]>([])
  const [filesError, setFilesError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const drafted = useRef('')
  useEffect(() => {
    if (!open) return
    setError(null)
    // A draft left as it was gives way to the next one, or to an empty page.
    setMessage((typed) => {
      if (typed.trim() && typed !== drafted.current) return typed
      return (drafted.current = draft ?? '')
    })
  }, [open, draft])

  async function takeScreenshot() {
    setCapturing(true)
    setCaptureFailed(false)
    try {
      const taken = await capturePage(form.current?.closest('dialog') ?? null)
      if (capture) URL.revokeObjectURL(capture.url)
      setCapture(taken)
      setCrop(taken.visible)
      setStrokes([])
      setAnnotating(true)
    } catch {
      setCaptureFailed(true)
    } finally {
      setCapturing(false)
    }
  }

  async function keepScreenshot(nextCrop: Rect, nextStrokes: Stroke[]) {
    if (!capture) return
    setCrop(nextCrop)
    setStrokes(nextStrokes)
    setAnnotating(false)
    try {
      const blob = await flatten(capture, nextCrop, nextStrokes)
      if (image) URL.revokeObjectURL(image.url)
      setImage({ blob, url: URL.createObjectURL(blob) })
    } catch {
      setCaptureFailed(true)
    }
  }

  function dropScreenshot() {
    if (capture) URL.revokeObjectURL(capture.url)
    if (image) URL.revokeObjectURL(image.url)
    setCapture(null)
    setCrop(null)
    setStrokes([])
    setImage(null)
    setAnnotating(false)
  }

  /** Adds files within the limits; says what was left out and why. */
  function addFiles(list: ArrayLike<File> | null | undefined) {
    const incoming = Array.from(list ?? [])
    if (incoming.length === 0) return
    setFilesError(null)
    const next = [...files]
    let problem: string | null = null
    for (const file of incoming) {
      if (next.length >= FILE_LIMIT) { problem = t('feedback.files.too_many', { max: FILE_LIMIT }); break }
      if (file.size > FILE_MAX_MB * MB) { problem = t('feedback.files.too_large', { name: file.name, max: FILE_MAX_MB }); continue }
      if (next.reduce((sum, chosen) => sum + chosen.file.size, file.size) > FILES_MAX_MB * MB) { problem = t('feedback.files.too_heavy', { max: FILES_MAX_MB }); continue }
      next.push({ file, url: PREVIEWABLE.test(file.type) ? URL.createObjectURL(file) : null })
    }
    setFiles(next)
    setFilesError(problem)
  }

  function removeFile(index: number) {
    const gone = files[index]
    if (gone?.url) URL.revokeObjectURL(gone.url)
    setFiles(files.filter((_, i) => i !== index))
    setFilesError(null)
  }

  function dropFiles() {
    for (const chosen of files) if (chosen.url) URL.revokeObjectURL(chosen.url)
    setFiles([])
    setFilesError(null)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const text = message.trim()
    if (!text || sending) return
    setSending(true)
    setError(null)
    const mapId = mapIdFromPath(path)
    const replay = sessionReplay === 'record' || sessionReplay === 'keep' ? await import('@/lib/replay') : null
    const replayId = replay?.currentReplayId()
    try {
      const body = new FormData()
      body.append('feedback[message]', text)
      body.append('feedback[path]', path)
      if (mapId) body.append('feedback[map_id]', String(mapId))
      body.append('feedback[wants_call]', String(wantsCall))
      if (replayId) body.append('feedback[sentry_replay_id]', replayId)
      for (const [key, value] of Object.entries(browserContext())) if (value) body.append(`feedback[context][${key}]`, value)
      if (image) body.append('feedback[screenshot]', image.blob, 'capture.jpg')
      for (const { file } of files) body.append('feedback[files][]', file, file.name)
      await api('/feedback', { method: 'POST', body })
      if (replayId) replay?.sendFeedbackToSentry(text, mapId)
      setMessage('')
      setWantsCall(false)
      dropScreenshot()
      dropFiles()
      onClose()
      toast(t('feedback.sent'), { tone: 'success' })
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.status === 429 ? t('feedback.rate_limited')
          : failure instanceof ApiError && failure.status === 422 && typeof failure.data.message === 'string' ? failure.data.message
            : t('feedback.error'),
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('feedback.title')}
      dismissOnBackdrop={false}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t('feedback.cancel')}</Button>
          <Button type="submit" form="feedback-form" disabled={!message.trim() || sending}>
            {sending ? (files.length > 0 ? t('feedback.files.sending') : t('feedback.sending')) : t('feedback.send')}
          </Button>
        </>
      }
    >
      <form
        ref={form}
        id="feedback-form"
        onSubmit={submit}
        className={`relative space-y-4 rounded-xl ${dragging ? 'outline-2 outline-offset-4 outline-dashed outline-prune-400' : ''}`}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
        onDrop={(e) => { if (e.dataTransfer.files.length > 0) { e.preventDefault(); addFiles(e.dataTransfer.files) } setDragging(false) }}
      >
        {dragging && (
          <p className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/90 font-serif text-xl text-prune-700">{t('feedback.files.drop')}</p>
        )}
        <p className="text-loam-600">{t('feedback.intro')}</p>
        <Field label={t('feedback.label')} error={error ?? undefined}>
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onPaste={(e) => { if (e.clipboardData.files.length > 0) { e.preventDefault(); addFiles(e.clipboardData.files) } }}
            rows={5}
            maxLength={MESSAGE_LIMIT}
            placeholder={t('feedback.placeholder')}
            autoFocus
          />
        </Field>
        <HandNote arrow="left" tone="loam" className="ml-2">{t('feedback.note')}</HandNote>
        <div className="space-y-2">
          {image ? (
            <figure className="flex items-start gap-3">
              <img src={image.url} alt={t('feedback.capture.alt')} className="h-24 w-36 shrink-0 rounded-lg object-cover object-top ring-1 ring-loam-200" />
              <figcaption className="flex flex-col items-start gap-1">
                <Button size="sm" variant="ghost" onClick={() => setAnnotating(true)}>
                  <PencilLine className="h-4 w-4" aria-hidden />{t('feedback.capture.edit')}
                </Button>
                <Button size="sm" variant="danger-ghost" onClick={dropScreenshot}>
                  <Trash2 className="h-4 w-4" aria-hidden />{t('feedback.capture.remove')}
                </Button>
              </figcaption>
            </figure>
          ) : (
            <>
              <Button size="sm" variant="secondary" onClick={takeScreenshot} disabled={capturing}>
                <Camera className="h-4 w-4" aria-hidden />
                {capturing ? t('feedback.capture.taking') : t('feedback.capture.attach')}
              </Button>
              <p className="text-sm text-loam-500">{captureFailed ? t('feedback.capture.failed') : t('feedback.capture.why')}</p>
            </>
          )}
        </div>
        <div className="space-y-2">
          <ChosenFiles files={files} onRemove={removeFile} />
          {files.length < FILE_LIMIT && (
            <Button size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>
              <Paperclip className="h-4 w-4" aria-hidden />{t('feedback.files.attach')}
            </Button>
          )}
          <input ref={fileInput} type="file" multiple accept={FILE_ACCEPT} className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          <p className={`text-sm ${filesError ? 'text-clay-700' : 'text-loam-500'}`} role={filesError ? 'alert' : undefined}>
            {filesError ?? t('feedback.files.why', { count: FILE_LIMIT, max: FILE_MAX_MB })}
          </p>
        </div>
        <label className="flex items-start gap-2.5 text-sm text-loam-700">
          <input type="checkbox" className="mt-0.5 rounded border-loam-300 text-prune-600" checked={wantsCall} onChange={(e) => setWantsCall(e.target.checked)} />
          <span>{t('feedback.wants_call')}</span>
        </label>
        <p className="text-sm text-loam-500">{t('feedback.context')}</p>
      </form>
      {annotating && capture && crop && (
        <ScreenshotAnnotator capture={capture} crop={crop} strokes={strokes} onDone={keepScreenshot} onCancel={() => (image ? setAnnotating(false) : dropScreenshot())} />
      )}
    </Dialog>
  )
}
