import clsx from 'clsx'
import { Check, MessageSquarePlus, RotateCcw, Trash2, X } from 'lucide-react'
import { Avatar } from '@/collab/Avatar'
import { CommentBody } from '@/collab/CommentBody'
import { CommentComposer } from '@/collab/CommentComposer'
import { timeAgo } from '@/collab/time'
import { Button } from '@/components/ui/Button'
import { ChipButton } from '@/components/ui/ChipButton'
import { confirmAction } from '@/components/ui/confirm'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import type { DocumentNote } from './types'
import type { DocumentNotes } from './useDocumentNotes'

/** The passage a note frames, as read from the PDF. */
function Quote({ text, clamp = false }: { text: string; clamp?: boolean }) {
  return (
    <p className={clsx('whitespace-pre-line border-l-[3px] border-humus-400 bg-humus-50/60 py-1 pl-2.5 pr-1 text-sm text-loam-700', clamp && 'line-clamp-2')}>
      {text}
    </p>
  )
}

/**
 * Beside the pages: the notes of the document, as in a PDF reader's comment
 * pane. « Commenter un passage » asks for a box on a page, then the first
 * message; each note opens on its discussion, answered here, and is marked
 * « Résolu » once settled. Resolved notes fold away but stay for the record.
 */
export function NotesPanel({ notes }: { notes: DocumentNotes }) {
  const resolvedCount = notes.notes.length - notes.open

  return (
    <section aria-label={t('documents.notes.title')} className="space-y-3">
      {notes.drawing ? (
        <div className="rounded-2xl bg-prune-50 p-3 text-sm text-prune-900" role="status">
          <p>{t('documents.notes.draw_hint')}</p>
          <Button size="sm" variant="ghost" className="mt-2" onClick={notes.cancel}><X className="h-4 w-4" />{t('common.cancel')}</Button>
        </div>
      ) : notes.draft ? (
        <div className="space-y-2 rounded-2xl bg-white p-3 ring-2 ring-prune-300">
          <p className="text-sm font-medium text-loam-800">{t('documents.notes.new_on_page', { page: notes.draft.page })}</p>
          {notes.draft.quote ? <Quote text={notes.draft.quote} clamp /> : <p className="text-sm text-loam-500">{t('documents.notes.no_quote')}</p>}
          <CommentComposer
            members={notes.members}
            notified={notes.notified}
            placeholder={t('documents.notes.placeholder')}
            submitLabel={t('documents.notes.publish')}
            busy={notes.busy}
            autoFocus
            onSubmit={notes.create}
            onCancel={notes.cancel}
          />
        </div>
      ) : (
        <Button size="sm" onClick={notes.startDrawing}><MessageSquarePlus className="h-4 w-4" />{t('documents.notes.add')}</Button>
      )}

      {notes.loaded && notes.notes.length === 0 && !notes.draft && (
        <p className="rounded-2xl bg-loam-50 p-3 text-sm text-loam-600">{t('documents.notes.empty')}</p>
      )}

      {notes.visible.length > 0 && (
        <ol className="space-y-2">
          {notes.visible.map((note) => (
            <li key={note.id}>
              <NoteCard note={note} number={notes.numbers.get(note.id) ?? 0} notes={notes} />
            </li>
          ))}
        </ol>
      )}

      {notes.loaded && notes.notes.length > 0 && notes.open === 0 && !notes.showResolved && (
        <p className="text-sm text-leaf-800">{t('documents.notes.all_resolved')}</p>
      )}
      {resolvedCount > 0 && (
        <ChipButton pressed={notes.showResolved} onClick={() => notes.setShowResolved(!notes.showResolved)}>
          {notes.showResolved ? t('documents.notes.hide_resolved') : t('documents.notes.show_resolved', { count: resolvedCount })}
        </ChipButton>
      )}
      {notes.notes.length > 0 && <p className="text-sm text-loam-500">{t('documents.notes.ai_hint')}</p>}
    </section>
  )
}

function NoteCard({ note, number, notes }: { note: DocumentNote; number: number; notes: DocumentNotes }) {
  const open = notes.selectedId === note.id
  const resolved = !!note.resolvedAt
  const [first, ...answers] = note.comments ?? []

  return (
    <article id={`note-${note.id}`} className={clsx('rounded-2xl ring-1 transition-colors', open ? 'bg-white ring-prune-300' : 'ring-loam-200', resolved && 'opacity-80')}>
      <RowButton className="p-2.5" aria-expanded={open} onClick={() => notes.select(open ? null : note.id, !open)}>
        <span className={clsx('mt-0.5 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 text-sm font-semibold text-white',
          resolved ? 'bg-leaf-600' : open ? 'bg-prune-700' : 'bg-humus-500')} aria-hidden>{number}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-loam-500">
            {t('documents.notes.meta', { page: note.page, name: note.authorName, when: timeAgo(note.createdAt) })}
          </span>
          {!open && note.body && <span className="mt-0.5 line-clamp-2 block text-sm text-loam-800">{note.body}</span>}
          <span className="mt-1 flex flex-wrap gap-x-3 text-sm">
            {note.replies > 0 && !open && <span className="text-prune-700">{t('documents.notes.replies', { count: note.replies })}</span>}
            {resolved && <span className="inline-flex items-center gap-1 text-leaf-800"><Check className="h-4 w-4" aria-hidden />{note.resolvedInVersion
              ? t('documents.notes.resolved_in_version', { number: note.resolvedInVersion })
              : t('documents.notes.resolved_by', { name: note.resolvedBy ?? '' })}</span>}
            {!note.onCurrentFile && <span className="text-humus-800">{t('documents.notes.earlier_version')}</span>}
          </span>
        </span>
      </RowButton>

      {open && (
        <div className="space-y-3 px-3 pb-3">
          {note.quote && <Quote text={note.quote} />}
          {first && <Message comment={first} />}
          {answers.map((comment) => <Message key={comment.id} comment={comment} />)}
          {!resolved && (
            <CommentComposer
              members={notes.members}
              placeholder={t('documents.notes.reply')}
              submitLabel={t('documents.notes.answer')}
              busy={notes.busy}
              onSubmit={(body) => notes.reply(note, body)}
            />
          )}
          <div className="flex flex-wrap gap-2">
            {note.canResolve && (resolved ? (
              <Button size="sm" variant="secondary" onClick={() => void notes.resolve(note, false)}><RotateCcw className="h-4 w-4" />{t('documents.notes.reopen')}</Button>
            ) : (
              <Button size="sm" variant="leaf" onClick={() => void notes.resolve(note, true)}><Check className="h-4 w-4" />{t('documents.notes.resolve')}</Button>
            ))}
            {note.canDelete && (
              <Button size="sm" variant="danger-ghost" onClick={async () => {
                const ok = await confirmAction({ title: t('documents.notes.confirm_delete'), body: t('documents.notes.confirm_delete_body'), confirmLabel: t('common.delete'), tone: 'danger' })
                if (ok) void notes.remove(note)
              }}><Trash2 className="h-4 w-4" />{t('common.delete')}</Button>
            )}
          </div>
        </div>
      )}
    </article>
  )
}

function Message({ comment }: { comment: NonNullable<DocumentNote['comments']>[number] }) {
  return (
    <div className="flex gap-2">
      <Avatar name={comment.author.name} url={comment.author.avatarUrl} agent={!!comment.agent} className="h-7 w-7 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-loam-500"><span className="font-medium text-loam-800">{comment.author.name}</span> · {timeAgo(comment.createdAt)}</p>
        <div className="text-sm text-loam-800"><CommentBody body={comment.body} mentions={comment.mentions} /></div>
      </div>
    </div>
  )
}
