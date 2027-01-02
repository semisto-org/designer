import clsx from 'clsx'
import { Check, ChevronRight, CloudRain, Flame, RefreshCw, ScanEye, Stethoscope, ThermometerSnowflake, ThermometerSun, TreeDeciduous, Undo2, Wind, Zap, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatDate } from '@/collab/time'
import { HelpButton } from '@/components/help/HelpButton'
import { Button, ButtonLink } from '@/components/ui/Button'
import { CompanionEmpty } from '@/components/ui/Companion'
import { Pill } from '@/components/ui/Pill'
import { t } from '@/lib/i18n'
import { useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { focusStore } from '@/map/focus/store'
import { RISK_KINDS, risksActions, useRisks, type RiskItem, type RiskKind } from '@/map/risks/store'

export const RISK_LUCIDE: Record<RiskKind, LucideIcon> = {
  fire: Flame, frost: ThermometerSnowflake, wind: Wind, rain: CloudRain, power_line: Zap, tree_fall: TreeDeciduous, chill: ThermometerSun,
}

/** One risk: what, why, what to do, where on the map, and « J'ai vu » once someone went to look. */
export function RiskCard({ item, focused = false, onShow }: { item: RiskItem; focused?: boolean; onShow?: () => void }) {
  const Icon = RISK_LUCIDE[item.kind]
  const editor = useEditor()
  const [saving, setSaving] = useState(false)
  const { seen } = item
  const setSeen = async (next: boolean) => {
    setSaving(true)
    try {
      await risksActions.setSeen(editor.map.id, item, next)
    } catch {
      editor.notify(t('risks.panel.seen_error'), 'error')
    } finally {
      setSaving(false)
    }
  }
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [focused])
  return (
    <li ref={ref} className={clsx('space-y-1.5 rounded-xl border p-3', focused ? 'border-prune-300 bg-prune-50' : 'border-loam-200 bg-white')}>
      <div className="flex items-start gap-2">
        <Icon className={clsx('mt-0.5 h-4 w-4 shrink-0', item.severity === 'high' ? 'text-clay-600' : 'text-humus-600')} aria-hidden />
        <p className="flex-1 text-sm font-semibold text-loam-900">{item.title}</p>
        <Pill tone={item.severity === 'high' ? 'clay' : 'humus'}>{t(`risks.severity.${item.severity}`)}</Pill>
      </div>
      <p className="text-sm text-loam-700">{item.why}</p>
      <p className="text-sm text-loam-700"><span className="font-medium text-loam-900">{t('risks.panel.todo')} </span>{item.todo}</p>
      {seen && (
        <p className="flex items-center gap-1.5 text-sm text-leaf-700">
          <Check className="h-4 w-4 shrink-0" aria-hidden />
          {seen.by ? t('risks.panel.seen_by', { date: formatDate(seen.at), name: seen.by }) : t('risks.panel.seen_on', { date: formatDate(seen.at) })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {editor.canEdit && !seen && (
          <Button variant="secondary" size="sm" disabled={saving} onClick={() => void setSeen(true)}><Check className="h-4 w-4" aria-hidden />{t('risks.panel.seen')}</Button>
        )}
        {onShow && item.featureIds.length > 0 && (
          <Button variant="ghost" size="sm" onClick={onShow}><ScanEye className="h-4 w-4" aria-hidden />{t('risks.panel.show')}</Button>
        )}
        {editor.canEdit && seen && (
          <Button variant="ghost" size="sm" disabled={saving} onClick={() => void setSeen(false)}><Undo2 className="h-4 w-4" aria-hidden />{t('risks.panel.unsee')}</Button>
        )}
      </div>
    </li>
  )
}

/**
 * « Risques extrêmes » (R05, Eric, December 2026): what fire, frost, wind,
 * heavy rain, an overhead line or a falling tree could do to this place,
 * read from what is drawn (Risks::Assessment), each with where to go and
 * look and what to do. A check-up, never an alarm: one goes to look and ticks
 * « J'ai vu » (shared by the team), which puts the risk away under « Déjà
 * vus » until it grows (MapRiskCheck). Two switches draw them on the map: the pictograms,
 * and the « Périmètres de sécurité » that follow the time strip.
 */
export default function RisksPanel() {
  const editor = useEditor()
  const risks = useRisks()
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const networks = editor.canEdit && !hidden.includes('networks')
  const all = risks.data?.items ?? []
  const items = all.filter((item) => !item.seen)
  const seen = all.filter((item) => item.seen)
  const focusSeen = seen.some((item) => item.key === risks.focusKey)

  const show = (item: RiskItem) => {
    risksActions.focus(item.key)
    focusStore.set({ ids: item.featureIds, label: item.title, strength: 'dim' })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-loam-600">{t('risks.panel.intro')}</p>
        <HelpButton slug="risques-extremes" compact />
      </div>
      <ButtonLink href={`/maps/${editor.map.id}/diagnosis`} variant="secondary" size="sm"><Stethoscope className="h-4 w-4" aria-hidden />{t('risks.panel.diagnosis')}</ButtonLink>

      {risks.failed && !risks.data && (
        <div className="space-y-2 rounded-lg bg-clay-50 p-3 text-sm text-clay-700">
          <p>{t('risks.panel.load_error')}</p>
          <Button variant="secondary" size="sm" onClick={() => void risksActions.load(editor.map.id, networks, true)}>
            <RefreshCw className="h-4 w-4" aria-hidden />{t('risks.panel.retry')}
          </Button>
        </div>
      )}
      {risks.loading && !risks.data && <p className="text-sm text-loam-500">{t('risks.panel.loading')}</p>}

      {all.length > 0 && <p className="font-serif text-xl leading-tight text-prune-800" role="status">{t('risks.panel.to_look_at', { count: items.length })}</p>}

      {risks.data && all.length === 0 && (
        <CompanionEmpty title={t('risks.panel.empty_title')} why={t('risks.panel.empty_why')} />
      )}

      {RISK_KINDS.map((kind) => {
        const ofKind = items.filter((item) => item.kind === kind)
        if (ofKind.length === 0) return null
        return (
          <section key={kind} className="space-y-2" aria-labelledby={`risks-kind-${kind}`}>
            <h3 id={`risks-kind-${kind}`} className="text-sm font-semibold text-loam-900">{t(`risks.kinds.${kind}`)} · {ofKind.length}</h3>
            <ul className="space-y-2">
              {ofKind.map((item) => <RiskCard key={item.key} item={item} focused={risks.focusKey === item.key} onShow={() => show(item)} />)}
            </ul>
          </section>
        )
      })}

      {seen.length > 0 && (
        <details open={focusSeen || undefined} className="group border-t border-loam-200 pt-3">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-prune-700 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
            {t('risks.panel.seen_title')} · {seen.length}
          </summary>
          <ul className="mt-3 space-y-2">
            {seen.map((item) => <RiskCard key={item.key} item={item} focused={risks.focusKey === item.key} onShow={() => show(item)} />)}
          </ul>
        </details>
      )}

      <div className="space-y-2 rounded-xl bg-loam-50 p-3">
        {([['show-on-map', risks.showOnMap, risksActions.setShowOnMap, 'show_on_map'], ['perimeters', risks.perimeters, risksActions.setPerimeters, 'perimeters']] as const).map(([id, on, toggle, key]) => (
          <div key={id} className="flex items-start gap-2.5">
            <input
              id={`risks-${id}`}
              type="checkbox"
              checked={on}
              onChange={(e) => toggle(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-loam-300 text-prune-600 focus:ring-prune-500"
            />
            <label htmlFor={`risks-${id}`} className="cursor-pointer text-sm text-loam-800">
              <span className="block font-medium">{t(`risks.panel.${key}`)}</span>
              <span className="block text-loam-600">{t(`risks.panel.${key}_hint`)}</span>
            </label>
          </div>
        ))}
        {editor.canEdit && !networks && <p className="text-sm text-loam-600">{t('risks.panel.networks_hidden')}</p>}
      </div>

      {risks.data && <p className="text-sm text-loam-600">{t('risks.panel.outdoors')}</p>}
    </div>
  )
}
