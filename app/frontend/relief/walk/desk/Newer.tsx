import { Eye, Gift, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { listNames } from '@/collab/messages/useClientGuests'
import { tf as t } from '@/lib/content'
import type { WalkDesk } from '../types.ts'

/**
 * The walk is no longer what its clients open: what is new, in the words of
 * the stops, what they would receive, and one gesture to give it to them.
 */
export function Newer({ desk, making, onGive, onSee }: { desk: WalkDesk; making: boolean; onGive: () => Promise<void>; onSee: () => void }) {
  const [busy, setBusy] = useState(false)
  const { difference } = desk.shared ?? {}
  if (!difference || !desk.stops.length) return null
  const quoted = (names: string[]) => listNames(names.map((name) => `« ${name} »`))
  const news = [
    ...(['added', 'removed', 'edited'] as const).flatMap((what) => (difference[what].length ? [t(`relief_walk.give.newer.${what}`, { names: quoted(difference[what]) })] : [])),
    ...(difference.moved ? [t('relief_walk.give.newer.moved')] : []),
  ]
  return (
    <div className="mb-4 border-b border-dashed border-prune-200 pb-3" data-newer>
      <h3 className="font-hand text-[1.4rem] font-bold leading-tight text-prune-800">{t('relief_walk.give.newer.title')}</h3>
      <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto font-hand text-xl leading-tight text-prune-950">{news.map((one) => <li key={one}>{one}</li>)}</ul>
      <p className="mt-2 text-sm leading-snug text-loam-700">{t('relief_walk.give.newer.gives', { count: desk.stops.length })}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <Button onClick={() => { setBusy(true); void onGive().finally(() => setBusy(false)) }} disabled={busy || making || !desk.open} className="min-h-[44px]">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Gift className="h-4 w-4" aria-hidden />}{t(busy ? 'relief_walk.give.newer.giving' : 'relief_walk.give.update')}
        </Button>
        <Button variant="ghost" onClick={onSee} disabled={busy || making} className="min-h-[44px]"><Eye className="h-4 w-4" aria-hidden />{t('relief_walk.give.newer.look')}</Button>
      </div>
    </div>
  )
}
