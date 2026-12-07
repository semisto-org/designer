import clsx from 'clsx'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Segmented'
import { t } from '@/lib/i18n'
import { PdfPages } from '@/documents/PdfPages'
import type { MapDocumentData, MapDocumentVersionData } from '@/types/documents'
import { ChangeText } from './ChangeText'
import type { CompareMode, VersionDiffState } from './useVersionDiff'

/** Where to look: a page of both PDFs, or one change of a text. */
export type CompareTarget = { page: number | null; change: number; at: number }

/**
 * « Comparer »: the document as it is and the version proposed for it,
 * side by side on a computer (one at a time on a phone, a switch above),
 * so that the team sees the new version in full before it replaces the
 * current one. A text document (Markdown) is read as one page, with the
 * removed words struck through and the added ones on green.
 */
export function VersionCompare({ doc, version, mode, diff, target, onClose }: {
  doc: MapDocumentData
  version: MapDocumentVersionData
  mode: CompareMode
  diff: VersionDiffState
  target: CompareTarget | null
  onClose: () => void
}) {
  const [pane, setPane] = useState<'current' | 'proposed'>('proposed')
  const pdf = mode.view === 'pdf'
  const image = mode.view === 'image'
  const current = t('documents.compare.current', { number: doc.versionNumber })
  const proposed = t('documents.compare.proposed')
  const goTo = target?.page ? { page: target.page, at: target.at } : null

  return (
    <div className="flex h-full w-full flex-col gap-2">
      <div className="mr-12 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-humus-100 px-3 py-1.5 text-humus-900">
        <p className="text-sm font-medium">{t('documents.compare.title')}</p>
        <Button variant="ghost" size="sm" onClick={onClose}><ArrowLeft className="h-4 w-4" />{t('documents.versions.back_to_current')}</Button>
      </div>
      {(pdf || image) && (
        <Segmented<'current' | 'proposed'> className="w-full md:hidden" label={t('documents.compare.title')} value={pane} onChange={setPane}
          options={[{ value: 'current', label: current }, { value: 'proposed', label: proposed, tone: 'humus' }]} />
      )}
      {(pdf || image) ? (
        <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-2">
          {[
            { key: 'current' as const, label: current, url: doc.previewUrl! },
            { key: 'proposed' as const, label: proposed, url: version.fileUrl },
          ].map((side) => (
            <section key={side.key} aria-label={side.label}
              className={clsx('min-h-0 flex-col rounded-2xl p-1', pane === side.key ? 'flex' : 'hidden md:flex',
                side.key === 'proposed' ? 'bg-humus-900/40 ring-2 ring-humus-400' : 'bg-white/5')}>
              <p className={clsx('mb-1 hidden self-center rounded-full px-3 py-0.5 text-sm font-medium md:block',
                side.key === 'proposed' ? 'bg-humus-100 text-humus-900' : 'bg-white/10 text-white')}>{side.label}</p>
              <div className="flex min-h-0 flex-1 items-center justify-center">
                {pdf
                  ? <PdfPages key={`${side.key}-${side.url}`} url={side.url} title={`${doc.title} · ${side.label}`} goTo={goTo} />
                  : <img src={side.url} alt={`${doc.title} · ${side.label}`} className="max-h-full max-w-full object-contain" />}
              </div>
            </section>
          ))}
        </div>
      ) : mode.view === 'text' ? (
        <TextCompare diff={diff} target={target} title={doc.title} />
      ) : (
        // Another kind of file than the document's: the proposal alone.
        <div className="flex min-h-0 flex-1 items-center justify-center">
          {version.preview === 'image' && <img src={version.fileUrl} alt={`${doc.title} · ${proposed}`} className="max-h-full max-w-full object-contain" />}
          {version.preview === 'pdf' && <PdfPages key={`v${version.id}`} url={version.fileUrl} title={`${doc.title} · ${proposed}`} />}
          {!version.preview && <p className="text-loam-200">{t('documents.compare.state.no_preview')}</p>}
        </div>
      )}
    </div>
  )
}

/** A text document with its changes in place, on a white page. */
function TextCompare({ diff, target, title }: { diff: VersionDiffState; target: CompareTarget | null; title: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!target || !box.current) return
    box.current.querySelector(`[data-change="${target.change}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [target])

  if (diff.status !== 'ready') {
    return (
      <p className="flex flex-1 items-center justify-center gap-2 text-loam-200">
        {diff.status === 'loading' && <Loader2 className="h-5 w-5 animate-spin" />}
        {t(`documents.compare.state.${diff.status}`)}
      </p>
    )
  }
  let index = -1
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-white p-6 text-loam-900 md:px-10" aria-label={title}>
      <div className="mx-auto max-w-3xl space-y-1 font-serif text-lg leading-relaxed">
        {diff.diff.blocks.map((block, i) => {
          if (block.op === 'eq') return block.lines.map((line, j) => <p key={`${i}-${j}`}>{line.text}</p>)
          index += 1
          return (
            <p key={i} data-change={index} className={clsx('-mx-2 rounded-lg px-2', target?.change === index && 'ring-2 ring-humus-400')}>
              <ChangeText parts={block.change.parts} />
            </p>
          )
        })}
      </div>
    </div>
  )
}
