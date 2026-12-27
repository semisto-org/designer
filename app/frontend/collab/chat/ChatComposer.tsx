import clsx from 'clsx'
import { Bold, Camera, Crosshair, Italic, List, ListOrdered, LocateFixed, Mic, Paperclip, Quote, Send, Strikethrough, Type, X } from 'lucide-react'
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { inputClass } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { Tooltip } from '@/components/ui/Tooltip'
import { t } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { LAYER_COLORS } from '@/map/layers/features'
import { devicePosition, uploadActions, useUploads } from '@/map/photos/upload'
import type { Mentionable } from '@/types/collab'
import { Avatar } from '../Avatar'
import { matchMembers, mentionQuery } from '../CommentComposer'
import { api } from '@/lib/api'
import { useDocumentUploads } from '@/documents/upload'
import type { MapDocumentData } from '@/types/documents'
import { splitDrop } from './attach'
import { citedIds, citeQuery, matchCitables, type Citable } from './cite'
import { continueList, toggleLines, toggleMark, type Field, type LineKind } from './format'
import { useChatHost } from './host'
import { VoiceBar } from './VoiceBar'
import { MAX_SECONDS, canRecord, useVoiceRecorder } from './voice'

/** A message ready to send: its text and what it points at on the map. */
export type ChatDraft = {
  body: string
  featureIds: number[]
  location: [number, number] | null
  photoId: number | null
  documentId: number | null
  /** Spoken: the recording, as the browser made it. */
  voice?: Blob
}

/** A document joined to a message stays under the library's own limit. */
const DOCUMENT_LIMITS = { maxBytes: 600 * 1024 * 1024 }

const MAX_LENGTH = 5000

/** The formatting buttons, in two groups: words, then lines. */
const MARKS = [
  { sign: '**', key: 'b', icon: Bold, label: 'collab.chat.format.bold' },
  { sign: '*', key: 'i', icon: Italic, label: 'collab.chat.format.italic' },
  { sign: '~~', key: null, icon: Strikethrough, label: 'collab.chat.format.strike' },
] as const
const LINES: { kind: LineKind; icon: typeof List; label: string }[] = [
  { kind: 'bullets', icon: List, label: 'collab.chat.format.bullets' },
  { kind: 'numbers', icon: ListOrdered, label: 'collab.chat.format.numbers' },
  { kind: 'quote', icon: Quote, label: 'collab.chat.format.quote' },
]

/** Whether the person keeps the formatting buttons in view, on this device. */
const FORMAT_KEY = 'chat-format-bar'
function readFormatBar(): boolean {
  try { return localStorage.getItem(FORMAT_KEY) === '1' } catch { return false }
}

/** What the discussion panel can ask of its message box: join a file dropped anywhere on it. */
export type ChatComposerHandle = {
  /** Joins the first picture as the photo, else the first file as a document; false when nothing can be joined. */
  attachFiles: (files: ArrayLike<File> | null | undefined) => boolean
  /** Whether a dropped file would be joined. */
  canAttach: boolean
}

type Suggestion =
  | { kind: 'member'; key: string; member: Mentionable }
  | { kind: 'feature'; key: string; item: Citable }

/**
 * The discussion's message box: « @ » mentions a member, « # » cites an
 * element of the map; the pin button pins the message where you stand (or
 * where you point on the map), the camera joins a photo taken on the spot,
 * the paperclip a document of any kind (kept out of the map's library until
 * someone adds it from the message). A file can also be pasted into the box
 * or dropped on the panel: a picture becomes the photo, anything else the
 * document.
 * « Aa » shows the formatting buttons (bold, lists…; ⌘B and ⌘I work without
 * them), which write the signs of `format.ts` in the text.
 * The microphone records a spoken message, in place of the box: it leaves with
 * the spot and the files already joined, and the text begun waits for it.
 * Enter sends on a computer (Shift+Enter for a new line); a phone keeps
 * Enter for new lines and sends with the button.
 */
export const ChatComposer = forwardRef<ChatComposerHandle, {
  members: Mentionable[]
  initial?: string
  initialFeatures?: { id: number; name: string }[]
  submitLabel?: string
  /** In place of the discussion's own (a thread). */
  placeholder?: string
  busy?: boolean
  autoFocus?: boolean
  /** Editing a sent message: its text and citations only. */
  editOnly?: boolean
  onSubmit: (draft: ChatDraft) => Promise<void> | void
  onCancel?: () => void
}>(function ChatComposer({ members, initial = '', initialFeatures = [], submitLabel, placeholder, busy, autoFocus, editOnly, onSubmit, onCancel }, ref) {
  const host = useChatHost()
  const invitation = placeholder ?? host.placeholder
  const { mapId, notify } = host
  const wide = useMediaQuery('(min-width: 768px)')
  const [text, setText] = useState(initial)
  const [cursor, setCursor] = useState(0)
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [location, setLocation] = useState<[number, number] | null>(null)
  const [locating, setLocating] = useState(false)
  const [upload, setUpload] = useState<string | null>(null)
  const [formatting, setFormatting] = useState(readFormatBar)
  const cited = useRef(new Map(initialFeatures.map((f) => [f.id, f.name])))
  const field = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const documentInput = useRef<HTMLInputElement>(null)
  const [doc, setDoc] = useState<MapDocumentData | null>(null)
  const pendingCursor = useRef<number | null>(null)
  const listId = useId()

  useLayoutEffect(() => {
    if (pendingCursor.current == null || !field.current) return
    field.current.focus()
    field.current.setSelectionRange(pendingCursor.current, pendingCursor.current)
    setCursor(pendingCursor.current)
    pendingCursor.current = null
  }, [text])

  // The box grows with the text (a list takes lines), then scrolls.
  useLayoutEffect(() => {
    const box = field.current
    if (!box) return
    box.style.height = 'auto'
    if (box.scrollHeight > box.clientHeight) box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`
  }, [text])

  const mentioning = mentionQuery(text, cursor)
  const citing = mentioning || mapId == null ? null : citeQuery(text, cursor)
  const suggestions: Suggestion[] = dismissed ? [] : mentioning
    ? matchMembers(members, mentioning.query).map((member) => ({ kind: 'member' as const, key: `m${member.id}`, member }))
    : citing ? matchCitables(host.citables, citing.query).map((item) => ({ kind: 'feature' as const, key: `f${item.id}`, item })) : []

  // The photo being sent: its id once on the server, and the spot it was taken.
  const uploads = useUploads()
  const sending = upload ? uploads.find((item) => item.key === upload) : undefined
  const photo = sending?.status === 'done' || sending?.status === 'duplicate' ? sending.photo : null
  useEffect(() => {
    if (sending?.status === 'error') {
      notify(sending.message ?? t('collab.chat.photo_failed'), 'error')
      setUpload(null)
    }
    // The photo pins the message only where it was really taken (its GPS, or the phone on the spot).
    if (photo && !location && photo.lng != null && photo.lat != null && (photo.locationSource === 'exif' || photo.locationSource === 'device')) setLocation([photo.lng, photo.lat])
  }, [sending?.status, sending?.message, photo, location, notify])

  // The document being sent: the library's uploader, kept out of the library (origin « chat »).
  const documentsUrl = `/maps/${mapId}/documents`
  const onDocSaved = useCallback((saved: MapDocumentData) => setDoc(saved), [])
  const docUploads = useDocumentUploads(documentsUrl, DOCUMENT_LIMITS, onDocSaved)
  const docSending = docUploads.uploads.find((u) => u.status === 'uploading')
  const docFailed = docUploads.uploads.find((u) => u.status === 'error')
  useEffect(() => {
    if (!docFailed) return
    notify(docFailed.message ?? t('collab.chat.document_failed'), 'error')
    docUploads.dismiss(docFailed.key)
  }, [docFailed, notify, docUploads])

  function removeDocument() {
    // Never sent with a message, it would only take room: it goes.
    if (doc) void api(`${documentsUrl}/${doc.id}`, { method: 'DELETE' }).catch(() => undefined)
    setDoc(null)
  }

  function insert(choice: Suggestion) {
    const typing = choice.kind === 'member' ? mentioning : citing
    if (!typing) return
    const word = choice.kind === 'member' ? `@${choice.member.handle}` : `#${choice.item.label}`
    if (choice.kind === 'feature') cited.current.set(choice.item.id, choice.item.label)
    const after = text.slice(cursor)
    pendingCursor.current = typing.start + word.length + 1
    setText(`${text.slice(0, typing.start)}${word} ${after.replace(/^ /, '')}`)
    setActive(0)
  }

  /** Rewrites the text as formatted, the way typing does, so ⌘Z takes it back. */
  function applyFormat(change: (current: Field) => Field) {
    const box = field.current
    if (!box) return
    const next = change({ text, start: box.selectionStart, end: box.selectionEnd })
    if (next.text.length > MAX_LENGTH) return
    box.focus()
    box.setSelectionRange(0, box.value.length)
    if (!document.execCommand(next.text ? 'insertText' : 'delete', false, next.text)) box.setRangeText(next.text, 0, box.value.length)
    setText(next.text)
    box.setSelectionRange(next.start, next.end)
    setCursor(next.start)
  }

  function toggleFormatBar() {
    const shown = !formatting
    setFormatting(shown)
    try { localStorage.setItem(FORMAT_KEY, shown ? '1' : '0') } catch { /* Private browsing: this visit only. */ }
    field.current?.focus()
  }

  function onType(e: ChangeEvent<HTMLTextAreaElement>) {
    const typed = e.target.value
    const at = e.target.selectionStart
    const broke = ['insertLineBreak', 'insertParagraph'].includes((e.nativeEvent as InputEvent).inputType)
    const list = broke ? continueList(typed, at) : null
    if (list && list.text.length <= MAX_LENGTH) pendingCursor.current = list.cursor
    setText(list?.text ?? typed)
    setCursor(list?.cursor ?? at)
    setDismissed(false)
    setActive(0)
  }

  const joining = (!!upload && !photo) || !!docSending

  async function submit() {
    const body = text.trim()
    if (!body || busy || joining) return
    try {
      await onSubmit({ body, featureIds: citedIds(body, cited.current), ...joined() })
    } catch {
      return // The chat already said why; the text stays for another try.
    }
    setText('')
    setCursor(0)
    cited.current.clear()
    clearJoined()
  }

  const joined = () => ({ location, photoId: photo?.id ?? null, documentId: doc?.id ?? null })

  function clearJoined() {
    setLocation(null)
    setUpload(null)
    setDoc(null)
  }

  const voice = useVoiceRecorder((reason) => notify(t(`collab.chat.voice.${reason}`), 'error'))

  async function sendVoice() {
    if (busy || joining) return
    const sound = await voice.finish()
    if (!sound) return
    try {
      await onSubmit({ body: '', featureIds: [], ...joined(), voice: sound })
    } catch {
      return // The recording stays for another try.
    }
    voice.discard()
    clearJoined()
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestions.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % suggestions.length); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + suggestions.length) % suggestions.length); return }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insert(suggestions[active] ?? suggestions[0]); return }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDismissed(true); return }
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
      const mark = MARKS.find((m) => m.key === e.key.toLowerCase())
      if (mark) { e.preventDefault(); applyFormat((current) => toggleMark(current, mark.sign)); return }
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || (wide && !e.shiftKey))) { e.preventDefault(); void submit() }
    if (e.key === 'Escape' && onCancel) onCancel()
  }

  async function pinHere() {
    setLocating(true)
    const position = await devicePosition()
    setLocating(false)
    if (position) setLocation([position.lng, position.lat])
    else notify(t('collab.chat.no_position'), 'error')
  }

  async function pinOnMap() {
    const spot = await host.pickSpot?.()
    if (spot) setLocation(spot)
    field.current?.focus()
  }

  const joins = !editOnly && mapId != null && host.canEdit
  const canAttachPhoto = joins && !(upload && !photo)
  const canAttachDocument = joins && !docSending
  const canAttach = canAttachPhoto || canAttachDocument

  /** Joins what was chosen, pasted or dropped: a picture as the photo, anything else as the document. */
  function attachFiles(files: ArrayLike<File> | null | undefined): boolean {
    const { photo: picture, document: other } = splitDrop(files)
    if (picture) return attach([picture])
    if (other) return attachDocument(other)
    return false
  }

  /** One document per message: a new one replaces the one waiting. */
  function attachDocument(chosen: File | undefined): boolean {
    if (!chosen || !canAttachDocument) return false
    if (doc) removeDocument()
    docUploads.add([chosen], { origin: 'chat' })
    return true
  }

  /** Joins the first picture among the files (the camera, a paste or a drop). */
  function attach(files: ArrayLike<File> | null | undefined): boolean {
    const chosen = splitDrop(files).photo
    if (!chosen || !canAttachPhoto || mapId == null) return false
    const [key] = uploadActions.add(mapId, [chosen], {
      source: wide ? 'web' : 'phone',
      // Only a phone knows where it stands: a computer's position comes from its
      // internet line, often far from the place, and would pin a screenshot there.
      useDevicePosition: !wide,
      fallbackPosition: location ? { lng: location[0], lat: location[1] } : undefined,
    })
    setUpload(key ?? null)
    return true
  }

  useImperativeHandle(ref, () => ({ attachFiles, canAttach }))

  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    // A copied screenshot or file joins the message; pasted text stays text.
    if (e.clipboardData.files.length > 0 && attachFiles(e.clipboardData.files)) e.preventDefault()
  }

  const activeId = suggestions[active] ? `${listId}-${suggestions[active].key}` : undefined
  return (
    <div className="relative">
      {voice.state !== 'idle' && <VoiceBar recorder={voice} busy={busy || joining} onSend={() => void sendVoice()} />}
      <textarea
        ref={field}
        rows={editOnly ? 3 : 2}
        value={text}
        autoFocus={autoFocus}
        maxLength={MAX_LENGTH}
        placeholder={invitation}
        aria-label={invitation}
        aria-autocomplete="list"
        aria-controls={suggestions.length ? listId : undefined}
        aria-activedescendant={suggestions.length ? activeId : undefined}
        className={clsx(inputClass, 'max-h-48 resize-none', voice.state !== 'idle' && 'hidden')}
        onChange={onType}
        onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
      {suggestions.length > 0 && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 bottom-full z-10 mb-1 max-h-64 overflow-y-auto rounded-xl bg-white py-1 shadow-lg ring-1 ring-loam-200">
          {suggestions.map((choice, i) => (
            <li
              key={choice.key}
              id={`${listId}-${choice.key}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); insert(choice) }}
              onMouseEnter={() => setActive(i)}
              className={clsx('flex cursor-pointer items-center gap-2 px-3 py-2 text-sm', i === active ? 'bg-prune-50 text-prune-800' : 'text-loam-700')}
            >
              {choice.kind === 'member' ? (
                <><Avatar name={choice.member.name} url={choice.member.avatarUrl} agent={choice.member.agent} className="h-6 w-6 text-sm" />{choice.member.handle}{choice.member.agent && <span className="text-loam-500">{t('agents.chat.mention_hint')}</span>}</>
              ) : (
                <><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: LAYER_COLORS[choice.item.layer] ?? 'var(--color-loam-500)' }} />{choice.item.label}</>
              )}
            </li>
          ))}
        </ul>
      )}

      {!editOnly && (location || upload || doc || docSending) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {location && (
            <ChipButton tone="prune" icon={<X />} onClick={() => setLocation(null)} title={t('collab.chat.unpin')}>
              {t('collab.chat.pin_set')}
            </ChipButton>
          )}
          {upload && (
            <ChipButton tone={photo ? 'leaf' : 'neutral'} icon={<X />} onClick={() => setUpload(null)} title={t('collab.chat.photo_remove')}>
              {photo ? t('collab.chat.photo_ready') : `${t('collab.chat.photo_sending')} ${sending?.progress ?? 0} %`}
            </ChipButton>
          )}
          {docSending && (
            <ChipButton tone="neutral" icon={<Paperclip />} disabled>
              {`${t('collab.chat.document_sending')} ${docSending.progress} %`}
            </ChipButton>
          )}
          {doc && !docSending && (
            <ChipButton tone="leaf" icon={<X />} onClick={removeDocument} title={t('collab.chat.document_remove')}>
              <span className="max-w-48 truncate">{doc.filename ?? doc.title}</span>
            </ChipButton>
          )}
        </div>
      )}

      {formatting && !host.withClient && voice.state === 'idle' && (
        <div role="toolbar" aria-label={t('collab.chat.format.title')} className="mt-2 flex items-center gap-0.5 rounded-xl bg-loam-50 p-0.5 ring-1 ring-loam-200">
          {MARKS.map(({ sign, icon: Mark, label, key }) => (
            <IconButton key={sign} size="sm" label={key ? `${t(label)} (${SHORTCUT}${key.toUpperCase()})` : t(label)} onMouseDown={keepFocus} onClick={() => applyFormat((current) => toggleMark(current, sign))}><Mark /></IconButton>
          ))}
          <span className="mx-1 h-5 w-px bg-loam-200" aria-hidden />
          {LINES.map(({ kind, icon: Line, label }) => (
            <IconButton key={kind} size="sm" label={t(label)} onMouseDown={keepFocus} onClick={() => applyFormat((current) => toggleLines(current, kind))}><Line /></IconButton>
          ))}
        </div>
      )}

      <div className={clsx('mt-2 flex items-center gap-1', voice.state !== 'idle' && 'hidden')}>
        {!host.withClient && (
          <ComposerTip title={t('collab.chat.format.title')} text={t('collab.chat.format.tip')}>
            <IconButton size="sm" label={t('collab.chat.format.title')} title={undefined} pressed={formatting} aria-expanded={formatting} onMouseDown={keepFocus} onClick={toggleFormatBar}><Type /></IconButton>
          </ComposerTip>
        )}
        {!editOnly && mapId != null && (
          <>
            <ComposerTip title={t('collab.chat.pin_here')} text={t('collab.chat.pin_here_tip')}>
              <IconButton size="sm" label={t('collab.chat.pin_here')} title={undefined} onClick={() => void pinHere()} disabled={locating} pressed={locating}>
                <LocateFixed />
              </IconButton>
            </ComposerTip>
            {host.pickSpot && (
              <ComposerTip title={t('collab.chat.pin_on_map')} text={t('collab.chat.pin_on_map_tip')}>
                <IconButton size="sm" label={t('collab.chat.pin_on_map')} title={undefined} onClick={() => void pinOnMap()} disabled={host.drawing}>
                  <Crosshair />
                </IconButton>
              </ComposerTip>
            )}
            {host.canEdit && (
              <>
                <ComposerTip title={t('collab.chat.photo')} text={t(wide ? 'collab.chat.photo_tip' : 'collab.chat.photo_tip_phone')}>
                  <IconButton size="sm" label={t('collab.chat.photo')} title={undefined} onClick={() => file.current?.click()} disabled={!!upload && !photo}>
                    <Camera />
                  </IconButton>
                </ComposerTip>
                <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { attach(e.target.files); e.target.value = '' }} />
                <ComposerTip title={t('collab.chat.document')} text={t(wide ? 'collab.chat.document_tip' : 'collab.chat.document_tip_phone')}>
                  <IconButton size="sm" label={t('collab.chat.document')} title={undefined} onClick={() => documentInput.current?.click()} disabled={!!docSending}>
                    <Paperclip />
                  </IconButton>
                </ComposerTip>
                <input ref={documentInput} type="file" className="hidden" onChange={(e) => { attachDocument(e.target.files?.[0]); e.target.value = '' }} />
              </>
            )}
          </>
        )}
        {!editOnly && !host.withClient && canRecord() && (
          <ComposerTip title={t('collab.chat.voice.record')} text={t('collab.chat.voice.tip', { minutes: MAX_SECONDS / 60 })}>
            <IconButton size="sm" label={t('collab.chat.voice.record')} title={undefined} onClick={() => void voice.start()} disabled={busy}><Mic /></IconButton>
          </ComposerTip>
        )}
        <span className="min-w-0 flex-1 truncate text-sm text-loam-500">{locating ? t('collab.chat.locating') : wide ? host.hint : ''}</span>
        {onCancel && <Button size="sm" variant="ghost" onClick={onCancel}>{t('common.cancel')}</Button>}
        <Button size="sm" onClick={() => void submit()} disabled={busy || text.trim() === '' || joining}>
          <Send className="h-4 w-4" />
          {submitLabel ?? t('collab.chat.send')}
        </Button>
      </div>
    </div>
  )
})

/** The buttons act on the selection: the text box keeps it, and the phone its keyboard. */
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

const SHORTCUT = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'

/** A composer button's tooltip: what it is, then what it does. Lined up left so it stays inside the panel. */
function ComposerTip({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <Tooltip align="start" content={<><span className="block font-medium">{title}</span><span className="block text-white/80">{text}</span></>}>
      {children}
    </Tooltip>
  )
}
