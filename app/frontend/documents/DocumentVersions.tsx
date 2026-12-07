import { Check, Download, Eye, FileUp, History, RotateCcw, Sparkles, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Textarea } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { Segmented } from '@/components/ui/Segmented'
import { confirmAction } from '@/components/ui/confirm'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { relativeTime } from '@/lib/relativeTime'
import { formatBytes } from '@/map/photos/format'
import { isPdf, pdfThumbnail, sendDocumentInParts, sendForm } from '@/documents/upload'
import { versionPartsEndpoint } from '@/documents/parts'
import type { MapDocumentData, MapDocumentVersionData } from '@/types/documents'
import { compareMode } from '@/documents/compare/useVersionDiff'

type VersionsAnswer = { document: MapDocumentData; versions: MapDocumentVersionData[] }

const isAnswer = (body: unknown): body is VersionsAnswer =>
  typeof body === 'object' && body !== null && typeof (body as { document?: { id?: unknown } }).document?.id === 'number'

/**
 * The « Versions » of a document, beside its viewer: the file shown now and
 * who put it there, the new versions proposed (seen by editors only, opened
 * in the viewer before deciding), the former files (download, restore), and
 * for editors « Remplacer par une nouvelle version », which keeps the
 * document's title, tags and addresses.
 */
export function DocumentVersions({ doc, endpoint, canEdit, onDocument, previewing, onPreview }: {
  doc: MapDocumentData
  /** /maps/:id/documents/:document_id/versions */
  endpoint: string
  canEdit: boolean
  onDocument: (doc: MapDocumentData) => void
  /** The proposal shown in the viewer instead of the current file. */
  previewing: MapDocumentVersionData | null
  onPreview: (version: MapDocumentVersionData | null) => void
}) {
  const [versions, setVersions] = useState<MapDocumentVersionData[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

  const apply = useCallback((answer: VersionsAnswer) => {
    setVersions(answer.versions)
    onDocument(answer.document)
  }, [onDocument])

  useEffect(() => {
    let live = true
    setError(null)
    api<VersionsAnswer>(endpoint).then((answer) => live && setVersions(answer.versions)).catch(() => live && setVersions([]))
    return () => { live = false }
  }, [endpoint, doc.versionNumber, doc.pendingVersions])

  async function act(version: MapDocumentVersionData, path: string, method = 'POST', done?: string) {
    setBusy(version.id)
    setError(null)
    try {
      apply(await api<VersionsAnswer>(`${endpoint}/${version.id}${path}`, { method }))
      if (previewing?.id === version.id) onPreview(null)
      if (done) toast(done, { tone: 'success' })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('documents.errors.generic'))
    } finally {
      setBusy(null)
    }
  }

  const proposed = versions.filter((v) => v.status === 'proposed')
  const past = versions.filter((v) => v.status === 'past')
  const declined = versions.filter((v) => v.status === 'declined')

  return (
    <section aria-labelledby={`versions-${doc.id}`} className="space-y-3 rounded-2xl bg-loam-50 p-3">
      <h3 id={`versions-${doc.id}`} className="flex items-center gap-1.5 text-sm font-medium text-loam-700">
        <History className="h-4 w-4" aria-hidden />{t('documents.versions.title')}
      </h3>
      <div className="text-sm text-loam-700">
        <p className="font-medium text-loam-900">
          {doc.fileReplacedBy && doc.fileReplacedAt
            ? t('documents.versions.current_by', { number: doc.versionNumber, name: doc.fileReplacedBy, when: relativeTime(doc.fileReplacedAt) })
            : t('documents.versions.current', { number: doc.versionNumber })}
        </p>
        {doc.versionNote && <p className="mt-0.5 whitespace-pre-line text-loam-600">{doc.versionNote}</p>}
      </div>

      {canEdit && proposed.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-humus-800">{t('documents.versions.pending_count', { count: proposed.length })}</p>
          {proposed.map((version) => (
            <div key={version.id} className="rounded-xl bg-humus-50 p-3 text-sm ring-1 ring-inset ring-humus-200">
              <VersionLine version={version} />
              {version.addressesNoteIds.length > 0 && (
                <p className="mt-1 text-sm font-medium text-prune-800">{t('documents.compare.answers_notes', { count: version.addressesNoteIds.length })}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {(version.preview || compareMode(doc, version).view === 'text') && (
                  <Button size="sm" variant={previewing?.id === version.id ? 'secondary' : 'ghost'} onClick={() => onPreview(previewing?.id === version.id ? null : version)}>
                    <Eye className="h-4 w-4" />{t('documents.versions.preview')}
                  </Button>
                )}
                <Button size="sm" disabled={busy === version.id} onClick={() => void act(version, '/accept', 'POST', t('documents.versions.replaced'))}>
                  <Check className="h-4 w-4" />{t('documents.versions.accept')}
                </Button>
                <Button size="sm" variant="ghost" disabled={busy === version.id} onClick={() => void act(version, '/decline')}>
                  <X className="h-4 w-4" />{t('documents.versions.decline')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {canEdit && <NewVersion endpoint={endpoint} onSent={(answer, mode) => {
        apply(answer)
        toast(t(mode === 'propose' ? 'documents.versions.proposed_done' : 'documents.versions.replaced'), { tone: 'success' })
      }} />}

      <div>
        <h4 className="mb-1 text-sm font-medium text-loam-700">{t('documents.versions.history')}</h4>
        {past.length === 0 ? (
          <p className="text-sm text-loam-500">{t('documents.versions.history_empty')}</p>
        ) : (
          <ul className="space-y-2">
            {past.map((version) => (
              <li key={version.id} className="rounded-xl bg-white p-2.5 text-sm ring-1 ring-inset ring-loam-200">
                <VersionLine version={version} />
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <a href={version.downloadUrl} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium text-prune-700 hover:bg-prune-50">
                    <Download className="h-4 w-4" />{t('documents.versions.download')}
                  </a>
                  {canEdit && (
                    <>
                      <Button size="sm" variant="ghost" disabled={busy === version.id} onClick={async () => {
                        const ok = await confirmAction({ title: t('documents.versions.restore_confirm', { number: version.number ?? '' }), confirmLabel: t('documents.versions.restore') })
                        if (ok) void act(version, '/restore')
                      }}>
                        <RotateCcw className="h-4 w-4" />{t('documents.versions.restore')}
                      </Button>
                      <IconButton label={t('documents.versions.delete')} tone="danger" size="sm" disabled={busy === version.id} onClick={async () => {
                        const ok = await confirmAction({ title: t('documents.versions.delete_confirm'), confirmLabel: t('common.delete'), tone: 'danger' })
                        if (ok) void act(version, '', 'DELETE')
                      }}>
                        <Trash2 className="h-4 w-4" />
                      </IconButton>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {canEdit && declined.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-loam-600">{t('documents.versions.declined_title')} ({declined.length})</summary>
          <ul className="mt-2 space-y-2">
            {declined.map((version) => (
              <li key={version.id} className="rounded-xl bg-white p-2.5 ring-1 ring-inset ring-loam-200">
                <VersionLine version={version} />
                {version.decidedBy && version.decidedAt && (
                  <p className="text-loam-500">{t('documents.versions.declined', { name: version.decidedBy, when: relativeTime(version.decidedAt) })}</p>
                )}
                <div className="mt-1.5 flex items-center gap-1">
                  <a href={version.downloadUrl} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium text-prune-700 hover:bg-prune-50">
                    <Download className="h-4 w-4" />{t('documents.versions.download')}
                  </a>
                  <IconButton label={t('documents.versions.delete')} tone="danger" size="sm" disabled={busy === version.id} onClick={async () => {
                    const ok = await confirmAction({ title: t('documents.versions.delete_confirm'), confirmLabel: t('common.delete'), tone: 'danger' })
                    if (ok) void act(version, '', 'DELETE')
                  }}>
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}

      {error && <p className="text-sm text-clay-700" role="alert">{error}</p>}
    </section>
  )
}

/** « Version 2 · plan-v2.pdf · 1,2 Mo », who and when, and the note. */
function VersionLine({ version }: { version: MapDocumentVersionData }) {
  return (
    <div className="text-loam-700">
      <p className="font-medium text-loam-900">
        {version.status === 'proposed' ? t('documents.versions.pending_title') : version.number ? t('documents.versions.number', { number: version.number }) : version.filename}
      </p>
      <p className="break-all text-loam-600">
        {version.filename}{version.byteSize ? ` · ${formatBytes(version.byteSize)}` : ''}
      </p>
      <p className="flex items-center gap-1 text-loam-600">
        {version.source === 'ai' && <Sparkles className="h-4 w-4 shrink-0 text-prune-600" aria-hidden />}
        {version.source === 'ai' && version.status !== 'past' ? t('documents.versions.by_ai') : version.uploadedBy ? t('documents.versions.by', { name: version.uploadedBy }) : null}
        {' '}{relativeTime(version.uploadedAt)}
      </p>
      {version.note && <p className="mt-0.5 whitespace-pre-line text-loam-700">{version.note}</p>}
    </div>
  )
}

/** « Remplacer par une nouvelle version »: a file, what changes, and whether it goes online now or waits. */
function NewVersion({ endpoint, onSent }: { endpoint: string; onSent: (answer: VersionsAnswer, mode: 'replace' | 'propose') => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [mode, setMode] = useState<'replace' | 'propose'>('replace')
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  function reset() {
    setOpen(false)
    setFile(null)
    setNote('')
    setMode('replace')
    setProgress(null)
  }

  async function submit() {
    if (!file) return
    setError(null)
    setProgress(0)
    // A heavy file travels in parts, like a heavy document (Cloudflare refuses any request over 100 MB).
    const parts = versionPartsEndpoint(endpoint, file.size)
    const form = new FormData()
    if (!parts) form.append('version[file]', file)
    form.append('version[note]', note.trim())
    if (mode === 'propose') form.append('version[proposed]', 'true')
    if (isPdf(file)) {
      const thumb = await pdfThumbnail(file)
      if (thumb) form.append('version[thumbnail]', thumb, 'apercu.jpg')
    }
    try {
      let answer: VersionsAnswer
      if (parts) {
        const sent = await sendDocumentInParts(parts.base, file, form, setProgress, parts.documentId)
        if (!sent) throw new Error(t('documents.errors.still_preparing', { name: file.name }))
        answer = await api<VersionsAnswer>(endpoint)
      } else {
        answer = await sendForm(endpoint, form, file, setProgress, isAnswer)
      }
      reset()
      onSent(answer, mode)
    } catch (e) {
      setProgress(null)
      setError((e as Error).message || t('documents.versions.errors.failed'))
    }
  }

  if (!open) {
    return (
      <Button size="sm" variant="secondary" onClick={() => { setOpen(true); setTimeout(() => input.current?.click(), 0) }}>
        <FileUp className="h-4 w-4" />{t('documents.versions.replace')}
      </Button>
    )
  }

  return (
    <div className="space-y-3 rounded-xl bg-white p-3 ring-1 ring-inset ring-loam-200">
      <input ref={input} type="file" className="sr-only" aria-label={t('documents.versions.choose_file')}
        onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <Button size="sm" variant="ghost" className="-ml-2" onClick={() => input.current?.click()}>
        <FileUp className="h-4 w-4" />{file ? file.name : t('documents.versions.choose_file')}
      </Button>
      <Field label={t('documents.versions.note_label')}>
        <Textarea rows={2} maxLength={2000} value={note} placeholder={t('documents.versions.note_placeholder')} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div>
        <p className="mb-1 text-sm font-medium text-loam-700">{t('documents.versions.mode_label')}</p>
        <Segmented label={t('documents.versions.mode_label')} value={mode} onChange={setMode} className="w-full"
          options={[{ value: 'replace', label: t('documents.versions.mode_replace') }, { value: 'propose', label: t('documents.versions.mode_propose') }]} />
        <p className="mt-1.5 text-sm text-loam-600">{t(mode === 'propose' ? 'documents.versions.propose_hint' : 'documents.versions.replace_hint')}</p>
      </div>
      {error && <p className="text-sm text-clay-700" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!file || progress != null} onClick={() => void submit()}>
          {progress != null ? t('documents.versions.sending', { progress }) : t('documents.versions.send')}
        </Button>
        <Button size="sm" variant="ghost" disabled={progress != null} onClick={reset}>{t('common.cancel')}</Button>
      </div>
    </div>
  )
}
