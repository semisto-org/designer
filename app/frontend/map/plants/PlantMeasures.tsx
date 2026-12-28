import { Ruler } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { HelpButton } from '@/components/help/HelpButton'
import { formatDecimal, todayIso } from '@/components/plants/format'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { t } from '@/lib/i18n'
import { measuresProperty } from '@/map/plants/properties'
import type { MapFeature } from '@/types'

/** Strata whose plants are measured on site: trees and shrubs. */
export const MEASURED_STRATA: readonly string[] = ['canopy', 'sub_canopy', 'shrub']

/** The range each measure accepts (PlantableFeature::MEASURE_RANGES). */
const RANGES = { measured_height: [0.05, 80], crown_width: [0.05, 60], trunk_girth: [1, 2000] } as const
type Key = keyof typeof RANGES

/**
 * What someone measures on a tree or a shrub in the ground: trunk girth at
 * 1.30 m (a string round the trunk), height and crown width, saved together.
 * The 3D view, the shade and the time strip then draw the plant at that size
 * instead of the catalogue's, and keep it growing from there. An emptied
 * field takes its measure away.
 */
export default function PlantMeasures({ feature, strata, save, onDone }: {
  feature: MapFeature
  strata: string
  save: (patch: Record<string, unknown>) => Promise<boolean>
  /** Saved or left. */
  onDone: (saved: boolean) => void
}) {
  const id = useId()
  const measures = measuresProperty(feature)
  const tree = strata !== 'shrub'
  const values: Record<Key, number | null> = { measured_height: measures?.height ?? null, crown_width: measures?.crown ?? null, trunk_girth: measures?.girth ?? null }
  const keys: Key[] = tree ? ['trunk_girth', 'measured_height', 'crown_width'] : ['measured_height', 'crown_width']
  const [typed, setTyped] = useState<Record<Key, string>>(() => ({
    measured_height: asText(values.measured_height), crown_width: asText(values.crown_width), trunk_girth: asText(values.trunk_girth),
  }))
  const [wrong, setWrong] = useState<Key | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next: Partial<Record<Key, number | null>> = {}
    for (const key of keys) {
      const text = typed[key].replace(',', '.').trim()
      const value = text === '' ? null : key === 'trunk_girth' ? Math.round(Number(text)) : Math.round(Number(text) * 100) / 100
      const [min, max] = RANGES[key]
      if (value !== null && !(Number.isFinite(value) && value >= min && value <= max)) { setWrong(key); return }
      next[key] = value
    }
    setWrong(null)
    setSaving(true)
    const any = keys.some((key) => next[key] != null)
    // The measures are of the day they are saved; the day goes away with the last one.
    const saved = await save({ ...next, measured_on: any ? todayIso() : null })
    setSaving(false)
    if (saved) onDone(true)
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="space-y-3 rounded-2xl bg-white p-3.5 text-sm shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 font-semibold text-loam-900"><Ruler className="h-4 w-4 text-leaf-700" aria-hidden />{t('plant_panel.measure.title')}</p>
        <HelpButton slug="mesurer-un-arbre" iconOnly label={t('plant_feature.measures.help')} />
      </div>
      {keys.map((key) => (
        <div key={key}>
          <label htmlFor={`${id}-${key}`} className="flex items-center gap-2.5">
            <span className="min-w-0 flex-1 font-medium text-loam-900">
              {t(`plant_panel.measure.${key}`)}
              <span className="block font-normal text-loam-600">{t(`plant_panel.measure.${key}_how`)}</span>
            </span>
            <Input id={`${id}-${key}`} inputMode="decimal" autoComplete="off" value={typed[key]} aria-invalid={wrong === key || undefined}
              aria-describedby={wrong === key ? `${id}-wrong` : undefined}
              onChange={(e) => setTyped({ ...typed, [key]: e.target.value })} className="min-h-11 !w-20 text-base" />
            <span className="w-6 text-loam-700">{key === 'trunk_girth' ? 'cm' : 'm'}</span>
          </label>
          {wrong === key && (
            <p id={`${id}-wrong`} role="alert" className="mt-1 text-clay-700">
              {t('plant_panel.measure.out_of_range', { min: formatDecimal(RANGES[key][0]), max: formatDecimal(RANGES[key][1]) })}
            </p>
          )}
        </div>
      ))}
      <HandNote tone="leaf">{t(tree ? 'plant_panel.measure.invite_tree' : 'plant_feature.measures.invite_shrub')}</HandNote>
      <p className="text-loam-600">{t('plant_feature.measures.hint')}</p>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => onDone(false)}>{t('common.cancel')}</Button>
        <Button type="submit" className="flex-1" disabled={saving}>{t('plant_panel.measure.save')}</Button>
      </div>
    </form>
  )
}

const asText = (value: number | null) => (value == null ? '' : String(value).replace('.', ','))
