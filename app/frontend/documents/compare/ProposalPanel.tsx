import clsx from 'clsx'
import { Check, Loader2, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { RowButton } from '@/components/ui/RowButton'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import { relativeTime } from '@/lib/relativeTime'
import type { DocumentNotes } from '@/documents/notes/useDocumentNotes'
import type { MapDocumentData, MapDocumentVersionData } from '@/types/documents'
import { ChangeText } from './ChangeText'
import type { CompareMode, VersionDiffState } from './useVersionDiff'

type VersionsAnswer = { document: MapDocumentData; versions: MapDocumentVersionData[] }

/** How many changes the list shows before « Voir les suivants ». */
const SHOWN = 40

/**
 * Beside « Comparer »: who proposes the version and why, the notes it says it
 * answers (resolved when it is accepted), every change found in its text
 * (pressing one shows it in both versions), then the decision.
 */
export function ProposalPanel({ doc, version, mode, diff, notes, endpoint, onGoTo, onDecided }: {
  doc: MapDocumentData
  version: MapDocumentVersionData
  mode: CompareMode
  diff: VersionDiffState
  notes: DocumentNotes | null
  /** /maps/:id/documents/:document_id/versions */
  endpoint: string | null
  onGoTo: (page: number | null, change: number) => void
  onDecided: (doc: MapDocumentData) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shown, setShown] = useState(SHOWN)
  const [chosen, setChosen] = useState<number | null>(null)
  const addressed = (notes?.notes ?? []).filter((note) => version.addressesNoteIds.includes(note.id))

  async function decide(path: '/accept' | '/decline') {
    if (!endpoint) return
    setBusy(true)
    setError(null)
    try {
      const answer = await api<VersionsAnswer>(`${endpoint}/${version.id}${path}`, { method: 'POST' })
      const open = addressed.filter((note) => !note.resolvedAt).length
      toast(path === '/accept'
        ? open > 0 ? t('documents.compare.accepted_with_notes', { count: open }) : t('documents.versions.replaced')
        : t('documents.compare.declined'), { tone: 'success' })
      onDecided(answer.document)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('documents.errors.generic'))
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-humus-50 p-3 text-sm ring-1 ring-inset ring-humus-200">
        <p className="font-medium text-humus-900">{t('documents.versions.pending_title')}</p>
        <p className="mt-0.5 flex items-center gap-1 text-loam-600">
          {version.source === 'ai' && <Sparkles className="h-4 w-4 shrink-0 text-prune-600" aria-hidden />}
          {version.source === 'ai' ? t('documents.versions.by_ai') : version.uploadedBy ? t('documents.versions.by', { name: version.uploadedBy }) : null}
          {' '}{relativeTime(version.uploadedAt)}
        </p>
        {version.note && <p className="mt-1.5 whitespace-pre-line text-loam-800">{version.note}</p>}
      </div>

      {addressed.length > 0 && (
        <section aria-labelledby="proposal-notes">
          <h3 id="proposal-notes" className="mb-1.5 text-sm font-medium text-loam-700">{t('documents.compare.notes_title', { count: addressed.length })}</h3>
          <ul className="space-y-1.5">
            {addressed.map((note) => (
              <li key={note.id} className="flex items-start gap-2 text-sm">
                <span className={clsx('mt-0.5 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 text-sm font-semibold text-white',
                  note.resolvedAt ? 'bg-leaf-600' : 'bg-prune-700')} aria-hidden>{notes?.numbers.get(note.id) ?? '·'}</span>
                <span className="min-w-0">
                  <span className="line-clamp-2 text-loam-800">{note.body ?? note.quote}</span>
                  <span className="text-loam-500">
                    {t('documents.viewer.page', { number: note.page })} · {note.authorName}
                    {note.resolvedAt && ` · ${t('documents.compare.note_already_resolved')}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-sm text-loam-600">{t('documents.compare.notes_hint')}</p>
        </section>
      )}

      {mode.source && (
        <section aria-labelledby="proposal-changes">
          <h3 id="proposal-changes" className="mb-1.5 text-sm font-medium text-loam-700">
            {diff.status === 'ready'
              ? t('documents.compare.changes_title', { count: diff.diff.changes.length })
              : t('documents.compare.changes')}
          </h3>
          {diff.status === 'ready' ? (
            diff.diff.changes.length === 0 ? (
              <p className="text-sm text-loam-600">{t('documents.compare.same_text')}</p>
            ) : (
              <>
                <p className="mb-2 text-sm text-loam-600">
                  <ins className="rounded bg-leaf-100 px-1 text-leaf-900 no-underline">{t('documents.compare.added', { count: diff.diff.added })}</ins>{' '}
                  <del className="rounded bg-clay-100 px-1 text-clay-800">{t('documents.compare.removed', { count: diff.diff.removed })}</del>
                </p>
                <ol className="space-y-1">
                  {diff.diff.changes.slice(0, shown).map((change, i) => (
                    <li key={i}>
                      <RowButton className={clsx('flex-col gap-0 p-2 text-sm', chosen === i && 'bg-humus-50 ring-1 ring-inset ring-humus-300')}
                        onClick={() => { setChosen(i); onGoTo(change.page, i) }}>
                        {change.page != null && <span className="font-medium text-loam-600">{t('documents.viewer.page', { number: change.page })}</span>}
                        <ChangeText parts={change.parts} compact className="text-loam-800" />
                      </RowButton>
                    </li>
                  ))}
                </ol>
                {diff.diff.changes.length > shown && (
                  <Button size="sm" variant="ghost" onClick={() => setShown((n) => n + SHOWN)}>
                    {t('documents.compare.more', { count: diff.diff.changes.length - shown })}
                  </Button>
                )}
              </>
            )
          ) : (
            <p className="flex items-center gap-2 text-sm text-loam-600">
              {diff.status === 'loading' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {t(`documents.compare.state.${diff.status}`)}
            </p>
          )}
        </section>
      )}

      {endpoint && (
        <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-loam-100 bg-white px-4 py-3">
          <p className="hidden text-sm text-loam-600 md:block">{t('documents.compare.decide_hint', { title: doc.title })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => void decide('/accept')}>
              <Check className="h-4 w-4" />{t('documents.compare.accept')}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void decide('/decline')}>
              <X className="h-4 w-4" />{t('documents.versions.decline')}
            </Button>
          </div>
          {error && <p className="text-sm text-clay-700" role="alert">{error}</p>}
        </div>
      )}
    </div>
  )
}
