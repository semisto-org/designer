import { Check, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { t } from '@/lib/i18n'
import type { MapFeature } from '@/types'
import type { Land } from './land.tsx'
import { useBoardOnLand, type Picked } from './onLand.tsx'
import type { FieldBoard, Phased, Phasing } from './types.ts'
import { dayText, spanText } from './words.ts'
import { PhaseFold, WorkList } from './WorkList.tsx'

const said = (error: unknown) => (error instanceof ApiError && typeof error.data.message === 'string' ? error.data.message : t('field_day.book.lost'))

/** The phases Semisto's method would make of the project, read before anything is written. */
export function PhasingPage({ mapId, phasing, board, elements, land, picked, onPick, onChanged, onKept, onLeave }: {
  mapId: number
  phasing: Phasing
  /** The board as it would be: its months on the land. */
  board: FieldBoard
  elements: MapFeature[]
  land: Land
  picked: Picked
  onPick: (picked: Picked) => void
  /** The project changed while one was reading: the phases as they are now. */
  onChanged: (phasing: Phasing) => void
  onKept: (made: Phased, board: FieldBoard) => void
  onLeave: () => void
}) {
  const [busy, setBusy] = useState(false)
  useBoardOnLand(board, elements, land, picked)
  async function keep() {
    setBusy(true)
    try {
      const { made, board } = await api<{ made: Phased; board: FieldBoard }>(`/maps/${mapId}/field_day/phasing`, { method: 'POST', body: { seen: phasing.seen } })
      onKept(made, board)
    } catch (error) {
      setBusy(false)
      toast(said(error), { tone: 'error' })
      if (error instanceof ApiError && error.data.phasing) onChanged(error.data.phasing as Phasing)
    }
  }
  return (
    <>
      <h2 className="font-serif text-[2rem] font-semibold leading-none text-loam-900">{t('field_day.phasing.title')}</h2>
      <p className="mt-3 text-base leading-snug text-loam-800">{t('field_day.phasing.intro')}</p>
      <div className="mt-3">
        {phasing.phases.map((phase) => (
          <PhaseFold key={phase.id} phase={phase} when={phase.startsOn && phase.endsOn ? spanText(phase.startsOn, phase.endsOn) : ''} open>
            <WorkList works={phase.works} picked={picked} onPick={onPick} />
          </PhaseFold>
        ))}
      </div>
      {phasing.networks > 0 && <p className="mt-1 text-sm leading-snug text-loam-700">{t('field_day.phasing.networks', { count: phasing.networks })}</p>}
      {phasing.moved.length > 0 && (
        <div className="mt-3 rounded-2xl bg-white/80 p-3.5 ring-1 ring-loam-200">
          <p className="text-sm font-semibold leading-snug text-loam-900">{t('field_day.phasing.moved')}</p>
          <ul className="mt-1 space-y-1 text-sm leading-snug text-loam-800">
            {phasing.moved.map((task) => (
              <li key={task.id}>{task.title}<span className="block text-loam-600">{t('field_day.phasing.moved_task', { from: dayText(task.from, { weekday: false }), to: dayText(task.to, { weekday: false, year: true }) })}</span></li>
            ))}
          </ul>
        </div>
      )}
      <div className="field-foot sticky -bottom-5 -mx-5 mt-4 flex flex-wrap gap-2 border-t border-loam-200 bg-paper px-5 py-3">
        <Button className="min-h-[44px]" disabled={busy} onClick={() => void keep()}>{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}{t('field_day.phasing.keep')}</Button>
        <Button variant="ghost" className="min-h-[44px]" disabled={busy} onClick={onLeave}>{t('field_day.phasing.not_now')}</Button>
      </div>
    </>
  )
}

/** Just kept: what was done, and the way back for as long as the 3D view stays open. */
export function PhasingKept({ mapId, made, onTakenBack }: { mapId: number; made: Phased; onTakenBack: (board: FieldBoard) => void }) {
  const [busy, setBusy] = useState(false)
  async function takeBack() {
    setBusy(true)
    try {
      const { board } = await api<{ board: FieldBoard }>(`/maps/${mapId}/field_day/phasing`, { method: 'DELETE', body: { made } })
      toast(t('field_day.phasing.taken_back'))
      onTakenBack(board)
    } catch (error) {
      setBusy(false)
      toast(said(error), { tone: 'error' })
      if (error instanceof ApiError && error.data.board) onTakenBack(error.data.board as FieldBoard)
    }
  }
  return (
    <div role="status" className="field-turn mt-4 rounded-2xl bg-white/80 p-3.5 ring-1 ring-loam-200">
      <p className="text-base font-semibold leading-snug text-loam-900">{t('field_day.phasing.kept', { count: made.phases.length + Object.keys(made.taken).length })}</p>
      <p className="mt-1 text-sm leading-snug text-loam-700">{t('field_day.phasing.kept_then')}</p>
      <Button size="sm" variant="secondary" className="mt-2.5 min-h-[44px]" disabled={busy} onClick={() => void takeBack()}>{busy && <Loader2 className="size-4 animate-spin" aria-hidden />}{t('field_day.phasing.take_back')}</Button>
    </div>
  )
}
