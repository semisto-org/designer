import { Shovel } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { plantedPrecision, todayIso, type PlantedPrecision } from '@/components/plants/format'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import type { MapFeature } from '@/types'
import { BottomSheet } from './BottomSheet'
import { useSaveProperties } from './hooks'
import { Choice } from './parts'

/**
 * The day a plant went into the ground: exact, by the year alone, or
 * unknown (a tree planted before the person arrived counts as grown).
 * Used by the slip « Il est en terre ? » and by the « Date » line of the sheet.
 */
export function PlantedForm({ feature, planted, onDone }: { feature: MapFeature; planted: boolean; onDone: () => void }) {
  const editor = useEditor()
  const save = useSaveProperties(feature)
  const p = feature.properties
  const before = plantedPrecision(p.planted_on_precision)
  const [date, setDate] = useState(planted && typeof p.planted_on === 'string' && before !== 'unknown' ? p.planted_on.slice(0, 10) : todayIso())
  const [precision, setPrecision] = useState<PlantedPrecision>(planted ? before : null)
  const [saving, setSaving] = useState(false)
  const toggle = (value: PlantedPrecision) => setPrecision(precision === value ? null : value)

  async function submit() {
    setSaving(true)
    const saved = await save({ planted_on: precision === 'unknown' ? todayIso() : date, planted_on_precision: precision })
    setSaving(false)
    if (!saved) return
    if (!planted) editor.notify(t('plant_feature.planted'))
    onDone()
  }

  return (
    <div className="space-y-3">
      {precision !== 'unknown' && (
        <Field label={t('plant_panel.planted.on')} hint={precision === 'year' ? t('plant_panel.planted.year_hint') : undefined}>
          <Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
        </Field>
      )}
      <div className="flex flex-wrap gap-2">
        <Choice on={precision === 'year'} onClick={() => toggle('year')}>{t('plant_panel.planted.approximate')}</Choice>
        <Choice on={precision === 'unknown'} onClick={() => toggle('unknown')}>{t('plant_panel.planted.unknown')}</Choice>
      </div>
      {precision === 'unknown' && <p className="text-loam-600">{t('plant_feature.mark_planted_unknown_hint')}</p>}
      <Button variant="leaf" className="min-h-11 w-full" disabled={saving || (precision !== 'unknown' && !date)} onClick={() => void submit()}>
        <Shovel className="h-4 w-4" aria-hidden />{t(planted ? 'plant_panel.planted.save' : 'plant_feature.mark_planted')}
      </Button>
      {planted && (
        <Button variant="ghost" size="sm" className="w-full"
          onClick={() => void save({ planted_on: null, planted_on_precision: null }).then((ok) => { if (ok) onDone() })}>
          {t('plant_panel.planted.undo')}
        </Button>
      )}
    </div>
  )
}

export function PlantedSheet({ feature, onClose }: { feature: MapFeature; onClose: () => void }) {
  return (
    <BottomSheet title={t('plant_panel.planted.title')} onClose={onClose}>
      <PlantedForm feature={feature} planted={false} onDone={onClose} />
    </BottomSheet>
  )
}
