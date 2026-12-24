import { Camera, LocateFixed, Send, X } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { Textarea } from '@/components/ui/Field'
import { ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { devicePosition } from '@/map/photos/upload'
import type { ClientDraft } from './useConversation'

/**
 * Where a client answers: a text, a photo or a file, a spot. Large targets,
 * no icon without its words; a message that fails to leave stays there.
 */
export function AnswerBox({ host, maxFileBytes, location, onLocation, nearby, onSend }: {
  host: string
  maxFileBytes: number
  location: [number, number] | null
  onLocation: (location: [number, number] | null) => void
  /** Whether a position is on their land, or close. */
  nearby: (location: [number, number]) => boolean
  onSend: (draft: ClientDraft) => Promise<void>
}) {
  const [body, setBody] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [locating, setLocating] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const ready = body.trim() !== '' || file != null

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setProblem(null)
    try {
      await onSend({ body: body.trim(), location, file })
      setBody('')
      setFile(null)
      onLocation(null)
    } catch (error) {
      setProblem(error instanceof ApiError && error.status < 500 ? error.message : t('messages.client.page.errors.network'))
    } finally {
      setBusy(false)
    }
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

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-2.5">
      <Textarea
        rows={2}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={5000}
        placeholder={t('messages.client.page.placeholder', { host })}
        aria-label={t('messages.client.page.placeholder', { host })}
        className="!text-base"
      />
      {(file || location) && (
        <div className="flex flex-wrap gap-1.5">
          {file && <ChipButton tone="leaf" icon={<X />} title={t('messages.client.page.file_remove', { name: file.name })} onClick={() => setFile(null)}><span className="max-w-56 truncate">{file.name}</span></ChipButton>}
          {location && <ChipButton tone="humus" icon={<X />} title={t('messages.client.page.place_remove')} onClick={() => onLocation(null)}>{t('messages.client.page.place_chosen')}</ChipButton>}
        </div>
      )}
      {problem && <p role="alert" className="text-sm text-clay-700">{problem}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()}><Camera className="h-5 w-5" aria-hidden />{t('messages.client.page.file')}</Button>
        <input ref={input} type="file" className="hidden" onChange={(event) => { choose(event.target.files?.[0]); event.target.value = '' }} />
        <Button variant="ghost" size="sm" disabled={locating} onClick={() => void here()}>
          <LocateFixed className="h-5 w-5" aria-hidden />{t(locating ? 'messages.client.page.locating' : 'messages.client.page.here')}
        </Button>
        <Button type="submit" disabled={!ready || busy} className="ml-auto"><Send className="h-4 w-4" aria-hidden />{t(busy ? 'messages.client.page.sending' : 'messages.client.page.send')}</Button>
      </div>
    </form>
  )
}
