import { CloudRain, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { BuildProgress } from '@/territories/BuildProgress'
import { useBuild } from '@/territories/useBuild'
import type { Storm } from '@/types/territories'

const s = (key: string, options?: Record<string, string | number>) => t(`territories.storm.${key}`, options)

/**
 * A past storm, beside the maquette: what replaying it on this land would
 * show, where the work stands, and once it is there the way to play it.
 */
export function StormCard({ territoryId, storm, canEdit, onPlay }: { territoryId: number; storm: Storm; canEdit: boolean; onPlay: () => void }) {
  const { state, error, sending, working, stopped, build } = useBuild(`/territories/${territoryId}/storms/${storm.storm}`, storm)
  if (!state.ready) return null
  if (working) return <BuildProgress text={state.step ? s(`steps.${state.step}`) : s(state.status)} progress={state.progress} />

  const fresh = state.sheets != null && state.sheets !== storm.sheets
  if (fresh) {
    return (
      <div role="status" className="grid gap-2">
        <p>{s('fresh')}</p>
        <Button size="sm" className="justify-self-start" onClick={() => { window.location.search = `?view=model&storm=${state.storm}` }}>{s('see')}</Button>
      </div>
    )
  }
  if (state.sheets) {
    return (
      <div className="grid gap-2">
        {stopped && <p className="text-clay-700">{s(state.status)}</p>}
        {error && <p className="text-clay-700" role="alert">{error}</p>}
        <div className="flex flex-wrap items-center gap-1">
          <Button size="sm" onClick={onPlay}><CloudRain className="h-4 w-4" aria-hidden />{s('replay')}</Button>
          {canEdit && <Button size="sm" variant="ghost" onClick={build} disabled={sending} title={s('built', { date: new Date(state.built_at ?? '').toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' }) })}><RefreshCw className="h-4 w-4" aria-hidden />{s('again')}</Button>}
        </div>
      </div>
    )
  }
  if (!canEdit) return null
  return (
    <div className="grid gap-2">
      <p>{stopped ? s(state.status) : s('offer')}</p>
      {error && <p className="text-clay-700" role="alert">{error}</p>}
      <Button size="sm" variant="leaf" className="justify-self-start" onClick={build} disabled={sending}><CloudRain className="h-4 w-4" aria-hidden />{s(stopped ? 'retry' : 'build')}</Button>
    </div>
  )
}
