import clsx from 'clsx'
import { Camera, CornerDownRight, LocateFixed, Mic, Send, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { VoiceBar } from '@/collab/chat/VoiceBar'
import { canRecord, useVoiceRecorder } from '@/collab/chat/voice'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { Textarea } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { devicePosition } from '@/map/photos/upload'
import type { ClientPageMessage } from './types'
import type { ClientDraft } from './useConversation'

/**
 * Where a client answers: a text or their voice, a photo or a file, a spot.
 * Large targets, no icon without its words; a message that fails to leave
 * stays there. A spoken message takes along what is already joined; the text
 * begun waits for it.
 */
export function AnswerBox({ host, maxFileBytes, location, onLocation, nearby, replyTo, onCancelReply, onSend }: {
  host: string
  maxFileBytes: number
  location: [number, number] | null
  onLocation: (location: [number, number] | null) => void
  /** Whether a position is on their land, or close. */
  nearby: (location: [number, number]) => boolean
  /** The message being answered. */
  replyTo: ClientPageMessage | null
  onCancelReply: () => void
  onSend: (draft: ClientDraft) => Promise<void>
}) {
  const [body, setBody] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [locating, setLocating] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const ready = body.trim() !== '' || file != null
  const voice = useVoiceRecorder((reason) => setProblem(t(`collab.chat.voice.${reason}`)))

  // One answers at once: the keyboard is there.
  const answering = replyTo?.id
  useEffect(() => { if (answering) form.current?.querySelector('textarea')?.focus({ preventScroll: true }) }, [answering])

  /** Sends it with what is joined; false, and why, when it did not leave. */
  async function leave(said: { body: string; voice?: Blob }): Promise<boolean> {
    setBusy(true)
    setProblem(null)
    try {
      await onSend({ ...said, location, file, replyTo: replyTo?.id ?? null })
      setFile(null)
      onLocation(null)
      onCancelReply()
      return true
    } catch (error) {
      setProblem(error instanceof ApiError && error.status < 500 ? error.message : t('messages.client.page.errors.network'))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy) return
    if (await leave({ body: body.trim() })) setBody('')
  }

  async function sendVoice() {
    if (busy) return
    const sound = await voice.finish()
    if (sound && await leave({ body: '', voice: sound })) voice.discard()
  }

  function choose(chosen: File | undefined) {
    if (!chosen) return
    if (chosen.size > maxFileBytes) return setProblem(t('messages.client.page.errors.too_large', { max: Math.round(maxFileBytes / 1024 / 1024) }))
    setProblem(null)
    setFile(chosen)
  }

  async function here() {
    setLocating(true)
    setProblem(null)
    const position = await devicePosition()
    setLocating(false)
    if (!position) return setProblem(t('messages.client.page.no_position'))
    const spot: [number, number] = [position.lng, position.lat]
    if (nearby(spot)) onLocation(spot)
    else setProblem(t('messages.client.page.far'))
  }

  const recording = voice.state !== 'idle'
  return (
    <form ref={form} onSubmit={(event) => void submit(event)} className="space-y-2.5">
      {replyTo && (
        <div className="flex items-center gap-2 rounded-xl bg-loam-50 py-1.5 pl-3 pr-1.5 text-sm text-loam-700 ring-1 ring-loam-200">
          <CornerDownRight className="h-4 w-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 truncate">{replyTo.side === 'me' ? t('messages.client.page.reply_to_me') : t('messages.client.page.reply_to', { name: replyTo.author })}</p>
          <IconButton size="sm" label={t('messages.client.page.reply_remove')} onClick={onCancelReply}><X /></IconButton>
        </div>
      )}
      {recording && <VoiceBar recorder={voice} busy={busy} onSend={() => void sendVoice()} />}
      <Textarea
        rows={2}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={5000}
        placeholder={t('messages.client.page.placeholder', { host })}
        aria-label={t('messages.client.page.placeholder', { host })}
        className={clsx('!text-base', recording && 'hidden')}
      />
      {(file || location) && (
        <div className="flex flex-wrap gap-1.5">
          {file && <ChipButton tone="leaf" icon={<X />} title={t('messages.client.page.file_remove', { name: file.name })} onClick={() => setFile(null)}><span className="max-w-56 truncate">{file.name}</span></ChipButton>}
          {location && <ChipButton tone="humus" icon={<X />} title={t('messages.client.page.place_remove')} onClick={() => onLocation(null)}>{t('messages.client.page.place_chosen')}</ChipButton>}
        </div>
      )}
      {problem && <p role="alert" className="text-sm text-clay-700">{problem}</p>}
      <div className={clsx('flex flex-wrap items-center gap-2', recording && 'hidden')}>
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()}><Camera className="h-5 w-5" aria-hidden />{t('messages.client.page.file')}</Button>
        {canRecord() && <Button variant="secondary" size="sm" disabled={busy} onClick={() => { setProblem(null); void voice.start() }}><Mic className="h-5 w-5" aria-hidden />{t('messages.client.page.voice')}</Button>}
        <input ref={input} type="file" className="hidden" onChange={(event) => { choose(event.target.files?.[0]); event.target.value = '' }} />
        <Button variant="ghost" size="sm" disabled={locating} onClick={() => void here()}>
          <LocateFixed className="h-5 w-5" aria-hidden />{t(locating ? 'messages.client.page.locating' : 'messages.client.page.here')}
        </Button>
        <Button type="submit" disabled={!ready || busy} className="ml-auto"><Send className="h-4 w-4" aria-hidden />{t(busy ? 'messages.client.page.sending' : 'messages.client.page.send')}</Button>
      </div>
    </form>
  )
}
