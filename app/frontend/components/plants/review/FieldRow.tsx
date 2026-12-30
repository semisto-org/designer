import clsx from 'clsx'
import { Check, Circle, CircleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Kbd } from '@/components/ui/Kbd'
import { RowButton } from '@/components/ui/RowButton'
import { sourceLabel } from '@/components/plants/ProvenanceBadge'
import { t } from '@/lib/i18n'
import { compared, decisionOf, fieldOf, isBlank, mergeOptions, mergePick, optionsOf, sameValue, type Option } from './model'
import type { Evidence, FieldDecision, MergeTarget, ReviewSheet, SheetField } from './types'
import type { Review } from './useReview'
import { ValueEditor } from './ValueEditor'
import { ValueView, fieldLabel, pageLabel, plainValue } from './values'

export type Mark = 'todo' | 'done' | 'cross' | 'open'
const MARKS: Record<Mark, ReactNode> = {
  todo: <CircleAlert className="h-5 w-5 text-humus-600" aria-hidden />,
  done: <Check className="h-5 w-5 text-leaf-600" strokeWidth={2.5} aria-hidden />,
  cross: <Check className="h-5 w-5 text-prune-400" strokeWidth={2.5} aria-hidden />,
  open: <Circle className="h-5 w-5 text-loam-300" aria-hidden />,
}

/** One line of the sheet: a quiet row, or the open one with everything needed to settle it. */
export function Line({ mark, label, value, status, on, onOpen, children }: {
  mark: Mark; label: string; value: ReactNode; status: string; on: boolean; onOpen: () => void; children: ReactNode
}) {
  if (!on) {
    return (
      <div className="border-t border-loam-100 first:border-t-0">
        <RowButton onClick={onOpen} className="px-3 py-2 sm:px-4">
          <span className="grid min-h-8 w-full grid-cols-[22px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-0.5 sm:grid-cols-[24px_138px_minmax(0,1fr)] sm:gap-x-3 min-[89.375rem]:grid-cols-[24px_150px_minmax(262px,1fr)_minmax(0,180px)]">
            {MARKS[mark]}
            <span className="text-loam-500">{label}</span>
            <span className="col-start-2 min-w-0 font-medium sm:col-start-3">{value}</span>
            <span className={clsx('col-start-2 text-sm leading-snug sm:col-start-3 min-[89.375rem]:col-start-4', mark === 'todo' ? 'text-humus-700' : 'text-loam-500')}>{status}</span>
          </span>
        </RowButton>
      </div>
    )
  }
  return (
    <section data-current-line aria-label={label} className="relative z-[1] rounded-2xl bg-prune-50 ring-2 ring-prune-500">
      <h3 className="flex items-center gap-3 px-3 pb-1 pt-3 font-sans text-lg font-semibold text-prune-700 sm:px-4">{MARKS[mark]}{label}</h3>
      <div className="px-2.5 pb-3.5 sm:px-4">{children}</div>
    </section>
  )
}

/** One possible answer, with what speaks for it. */
export function Choice({ keyHint, chosen, wide, onPick, value, children }: {
  keyHint: string; chosen: boolean; wide?: boolean; onPick: () => void; value: ReactNode; children: ReactNode
}) {
  return (
    <div className={clsx('mt-2 rounded-xl bg-white ring-inset sm:flex', wide && 'sm:flex-col', chosen ? 'ring-2 ring-leaf-600' : 'ring-1 ring-prune-200 hover:ring-prune-500')}>
      <RowButton aria-pressed={chosen} onClick={onPick} className={clsx('min-h-12 items-center! px-3 py-2 font-semibold hover:bg-transparent!', !wide && 'sm:w-[44%]! sm:shrink-0')}>
        <Kbd className="min-w-7.5!">{keyHint}</Kbd><span className="min-w-0">{value}</span>
      </RowButton>
      <div className={clsx('min-w-0 flex-1 space-y-1.5 px-3 pb-3 text-sm leading-snug text-loam-500', wide ? 'sm:-mt-1 sm:pl-13' : 'sm:py-3 sm:pl-0')}>{children}</div>
    </div>
  )
}

/** What a page says: press to read it in its context. */
export function Says({ evidence: e, onRead }: { evidence: Evidence; onRead: () => void }) {
  if (!e.citable) return <p>{t('plant_review.row.crossed_with')}</p>
  return (
    <RowButton onClick={onRead} className="block! rounded-md! hover:bg-transparent! hover:underline">
      <b className="font-semibold text-loam-900">{pageLabel(e.page)}</b> {e.excerpt ? <q className="[quotes:'«_'_'_»']">{e.excerpt}</q> : e.note}
    </RowButton>
  )
}

function decided(d: FieldDecision): string {
  if (isBlank(d.value)) return t('plant_review.row.left_empty')
  const from = d.page === 'web' ? t('plant_review.row.from_page') : d.page === 'observed' ? t('plant_review.row.from_outdoors')
    : d.page ? t('plant_review.row.from', { source: pageLabel(d.page) }) : t('plant_review.row.unsourced')
  const how = t(d.how === 'keep' ? 'plant_review.row.kept' : d.how === 'take' ? 'plant_review.row.taken' : 'plant_review.row.written')
  return d.how === 'keep' ? how : `${how}, ${from}`
}

function statusOf(f: SheetField, options: Option[], review: Review): string {
  if (f.state === 'decide' || f.state === 'partly') {
    const other = f.evidence.find((e) => e.citable && (e.relation === 'differs' || e.relation === 'adds'))
    if (other) return t('plant_review.row.says', { source: pageLabel(other.page), value: plainValue(f.field, other.value, review.specs) })
    if (f.warning) return t('plant_review.row.neighbours')
  }
  if (f.state === 'cross') return t('plant_review.row.cross')
  const pages = [...new Set(options[0].by.filter((e) => e.citable).map((e) => pageLabel(e.page)))]
  return pages.length ? pages.join(', ') : f.source === 'observed' || f.source === 'web' ? sourceLabel(f.source) : t('plant_review.row.open')
}

/** A value of the sheet, in the « Par fiche » view or under the plant's name in « Par champ ». */
export function FieldRow({ sheet: s, field, review, label }: { sheet: ReviewSheet; field: string; review: Review; label?: string }) {
  const f = fieldOf(s, field)
  if (!f) return null
  const on = review.sheet?.id === s.id && review.line === field
  const d = decisionOf(s, field)
  const options = optionsOf(f, review.specs[field])
  const mark: Mark = d ? 'done' : f.state === 'decide' ? 'todo' : f.state === 'cross' ? 'cross' : f.state === 'open' ? 'open' : 'done'
  const pfaf = compared(f)
  const wide = review.specs[field].kind === 'months'
  return (
    <Line mark={mark} label={label ?? fieldLabel(field)} on={on} onOpen={() => review.focus(s.id, field)}
      value={<ValueView field={field} value={d ? d.value : f.value} specs={review.specs} />} status={d ? decided(d) : statusOf(f, options, review)}>
      {f.warning && <p className="mb-1 mt-1 text-loam-500">{t('plant_review.row.neighbours_why', { count: f.warning.count, genus: f.warning.genus ?? '' })}</p>}
      {review.locked ? <Choice keyHint="↵" chosen onPick={() => undefined} value={<ValueView field={field} value={d ? d.value : f.value} specs={review.specs} />}>{f.evidence.map((e, i) => <Says key={i} evidence={e} onRead={() => read(review, e)} />)}</Choice>
        : review.draft ? <ValueEditor sheet={s} field={field} review={review} /> : (
          <>
            {options.map((o, i) => (
              <Choice key={i} keyHint={o.own ? '↵' : String(i)} wide={wide} chosen={!!d && d.how !== 'edit' && sameValue(d.value, o.value)} onPick={() => review.choose(i)}
                value={o.own && isBlank(o.value) ? t('plant_review.row.leave_empty') : <ValueView field={field} value={o.value} before={i ? f.value : undefined} specs={review.specs} />}>
                {o.own && <p>{t(isBlank(o.value) ? 'plant_review.row.sheet_silent' : 'plant_review.row.from_import')}</p>}
                {o.by.map((e, j) => <Says key={j} evidence={e} onRead={() => read(review, e)} />)}
                {o.neighbours && <p>{t('plant_review.row.neighbours_strata', { genus: f.warning?.genus ?? '' })}</p>}
                {o.both && <p>{t('plant_review.row.both_lists')}</p>}
              </Choice>
            ))}
            {d?.how === 'edit' && !options.some((o) => sameValue(o.value, d.value)) && (
              <Choice keyHint="E" chosen wide={wide} onPick={() => review.edit()} value={<ValueView field={field} value={d.value} before={f.value} specs={review.specs} />}>
                <p>{decided(d)}</p>
              </Choice>
            )}
            {pfaf.length > 0 && <p className="mt-2.5 text-sm text-loam-500">{t('plant_review.row.compare', { values: pfaf.map((e) => plainValue(field, e.value, review.specs).toLowerCase()).join(' ; ') })}</p>}
            <Button variant="ghost" className="mt-1.5 min-h-11 pl-1.5! font-medium!" onClick={() => review.edit()}><Kbd>E</Kbd>{t('plant_review.row.write')}</Button>
          </>
        )}
    </Line>
  )
}

function read(review: Review, e: Evidence) {
  review.setTab(e.page)
  review.setReaderOpen(true)
}

const WHO = { kept: 'plant_review.merge_row.kept', this: 'plant_review.merge_row.this', both: 'plant_review.merge_row.both' } as const

/** A value the two sheets of a merge do not agree on: the catalogue's stays unless one chooses. */
export function MergeRow({ sheet: s, target, field, review }: { sheet: ReviewSheet; target: MergeTarget; field: string; review: Review }) {
  const options = mergeOptions(s, target, field)
  const pick = mergePick(s, target, field)
  const chosen = options.find((o) => o.pick === pick) ?? options[0]
  return (
    <Line mark="done" label={fieldLabel(field)} on={review.line === field} onOpen={() => review.focus(s.id, field)}
      value={<ValueView field={field} value={chosen.value} specs={review.specs} />} status={t(WHO[chosen.pick])}>
      {options.map((o, i) => (
        <Choice key={o.pick} keyHint={String(i + 1)} wide chosen={o.pick === chosen.pick} onPick={() => review.pickMerge(field, o.pick)}
          value={<ValueView field={field} value={o.value} before={i ? options[0].value : undefined} specs={review.specs} />}>
          <p>{t(WHO[o.pick])}</p>
        </Choice>
      ))}
    </Line>
  )
}
