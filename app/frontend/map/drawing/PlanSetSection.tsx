import { ArrowDown, ArrowUp, Crosshair, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { confirmAction } from '@/components/ui/confirm'
import { formatNumber, t } from '@/lib/i18n'
import type { PrintView } from '@/map/drawing/planSetRows'

export type PlanSetLists = 'each' | 'summary' | 'none'
export type AreaChoice = { id: number; name: string }

/**
 * The « Jeu de plans » part of the PDF sheet (Eric, 2026-12-09): the views
 * already in the set, in order (show one on the map, move it, take it out),
 * and the frame on the map to add as the next view, with its title and,
 * optionally, the zone or patch whose plants alone it numbers. The frame
 * itself (paper, orientation, scale, centre) is set above, as for one plan.
 */
export function PlanSetSection({
  views, canEdit, areas, zoneId, onZone, nextTitle, onAdd, onShow, onMove, onRemove, busy,
}: {
  views: PrintView[]
  canEdit: boolean
  areas: AreaChoice[]
  zoneId: number | null
  onZone: (id: number | null) => void
  nextTitle: string
  onAdd: (title: string) => Promise<void>
  onShow: (view: PrintView) => void
  onMove: (view: PrintView, to: number) => void
  onRemove: (view: PrintView) => void
  busy: boolean
}) {
  const [title, setTitle] = useState('')
  const [adding, setAdding] = useState(false)

  async function add() {
    setAdding(true)
    try {
      await onAdd(title.trim() || nextTitle)
      setTitle('')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <span className="block text-sm font-medium text-loam-700">{t('plan_set.views_title')}</span>
        {views.length === 0 ? (
          <p className="mt-1 text-sm text-loam-500">{t(canEdit ? 'plan_set.empty' : 'plan_set.empty_reader')}</p>
        ) : (
          <ol className="mt-1 divide-y divide-loam-100 rounded-lg ring-1 ring-loam-200">
            {views.map((view, i) => (
              <li key={view.id} className="flex gap-2 py-2 pl-2 pr-1">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-prune-600 text-sm font-semibold text-white">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-loam-900">{view.title}</span>
                  <span className="block text-sm text-loam-500">
                    {t('plan_set.view_meta', { scale: formatNumber(view.scale), paper: view.paper, orientation: t(`drawing.pdf.${view.orientation}`).toLowerCase() })}
                    {view.zoneName ? ` · ${t('plan_set.zone_meta', { zone: view.zoneName })}` : ''}
                  </span>
                  <span className="-ml-1.5 mt-0.5 flex items-center">
                    <IconButton size="sm" label={t('plan_set.show')} onClick={() => onShow(view)}><Crosshair /></IconButton>
                    {canEdit && (
                      <>
                        <IconButton size="sm" label={t('plan_set.up')} disabled={i === 0 || busy} onClick={() => onMove(view, i - 1)}><ArrowUp /></IconButton>
                        <IconButton size="sm" label={t('plan_set.down')} disabled={i === views.length - 1 || busy} onClick={() => onMove(view, i + 1)}><ArrowDown /></IconButton>
                        <IconButton
                          size="sm"
                          tone="danger"
                          label={t('plan_set.remove')}
                          disabled={busy}
                          onClick={async () => {
                            if (await confirmAction({ title: t('plan_set.remove_confirm', { title: view.title }), confirmLabel: t('plan_set.remove'), tone: 'danger' })) onRemove(view)
                          }}
                        >
                          <Trash2 />
                        </IconButton>
                      </>
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {canEdit && (
        <div className="space-y-2 rounded-lg bg-loam-50 p-3">
          <span className="block text-sm font-medium text-loam-700">{t('plan_set.add_title')}</span>
          <Field label={t('plan_set.view_title')}>
            <Input value={title} maxLength={120} placeholder={nextTitle} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          {areas.length > 0 && (
            <Field label={t('plan_set.zone')} hint={zoneId != null ? t('plan_set.zone_hint') : undefined}>
              <Select value={zoneId == null ? '' : String(zoneId)} onChange={(e) => onZone(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{t('plan_set.zone_all')}</option>
                {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
              </Select>
            </Field>
          )}
          <Button variant="secondary" className="w-full" disabled={adding || busy} onClick={() => void add()}>
            <Plus className="h-4 w-4" />
            {t('plan_set.add')}
          </Button>
        </div>
      )}

    </div>
  )
}
