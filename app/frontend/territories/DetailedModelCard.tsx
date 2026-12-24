import { RefreshCw, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { BuildProgress } from '@/territories/BuildProgress'
import { useBuild } from '@/territories/useBuild'
import type { DetailedModel } from '@/types/territories'

const d = (key: string, options?: Record<string, string | number>) => t(`territories.detailed.${key}`, options)

/**
 * The commune's own detailed model, beside the maquette: what it would
 * bring and « Construire » while there is none, where its build stands
 * (hours the first time: people may leave), and once it is there what it
 * holds and « Mettre à jour ». The maquette on screen keeps the version it
 * opened with; a new one shows when the page opens again.
 */
export function DetailedModelCard({ territoryId, model, canEdit }: { territoryId: number; model: DetailedModel; canEdit: boolean }) {
  const { state, error, sending, working, stopped, build } = useBuild(`/territories/${territoryId}/model`, model)

  const number = (value: number | undefined) => (value ?? 0).toLocaleString(localeTag())
  const date = state.built_at ? new Date(state.built_at).toLocaleDateString(localeTag(), { day: 'numeric', month: 'long', year: 'numeric' }) : ''
  const fresh = state.tiles != null && state.tiles !== model.tiles

  if (fresh) {
    return (
      <div role="status" className="grid gap-2">
        <p>{d('fresh', { buildings: number(state.buildings), trees: number(state.trees) })}</p>
        <Button size="sm" className="justify-self-start" onClick={() => window.location.reload()}>{d('show')}</Button>
      </div>
    )
  }
  if (working) return <BuildProgress text={state.step ? d(`steps.${state.step}`) : d(state.status)} progress={state.progress} />
  if (state.tiles) {
    return (
      <div className="grid gap-2">
        <p>{d('built', { date, buildings: number(state.buildings), trees: number(state.trees) })}</p>
        {stopped && <p className="text-clay-700">{d(state.status)}</p>}
        {error && <p className="text-clay-700" role="alert">{error}</p>}
        {canEdit && <Button size="sm" variant="ghost" className="-ml-3 justify-self-start" onClick={build} disabled={sending}><RefreshCw className="h-4 w-4" aria-hidden />{d('update')}</Button>}
      </div>
    )
  }
  if (!canEdit) return null
  return (
    <div className="grid gap-2">
      <p>{stopped ? d(state.status) : d('offer')}</p>
      {error && <p className="text-clay-700" role="alert">{error}</p>}
      <Button size="sm" variant="leaf" className="justify-self-start" onClick={build} disabled={sending}><Sparkles className="h-4 w-4" aria-hidden />{d(stopped ? 'again' : 'build')}</Button>
    </div>
  )
}
