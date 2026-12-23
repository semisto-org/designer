import { Magnet, Scissors } from 'lucide-react'
import { formatDecimal } from '@/components/plants/format'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { HandNote } from '@/components/ui/HandNote'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { supportBearing } from '@/map/plants/espalier'
import { espalierBearing, keptProperty } from '@/map/plants/properties'
import { ESPALIER_BEARING, KEPT_RANGE, MANAGED_SIZE, type PlantTraining } from '@/relief/growth'
import type { MapFeature } from '@/types'

/**
 * « Tenu par la taille »: the height and width pruning holds a pollard, a
 * coppice or an espalier to, which its crown, its shade and the 3D view never
 * grow past; and, for an espalier, the direction of its wires.
 */
export default function KeptSizeFields({ feature, training, save }: {
  feature: MapFeature
  training: Exclude<PlantTraining, 'free'>
  save: (patch: Record<string, unknown>) => Promise<void>
}) {
  const editor = useEditor()
  const kept = keptProperty(feature)
  const bearing = espalierBearing(feature)
  const usual = MANAGED_SIZE[training]
  const fields = [
    { key: 'kept_height', value: kept?.height ?? null, usual: usual.height },
    { key: 'kept_width', value: kept?.width ?? null, usual: usual.spread },
  ] as const

  if (!editor.canEdit) {
    if (!kept) return null
    return (
      <p className="text-loam-600">
        {t('plant_feature.kept.title')} : <span className="font-medium text-loam-900">
          {fields.filter((f) => f.value != null).map((f) => t(`plant_feature.kept.value_${f.key}`, { value: formatDecimal(f.value!) })).join(' · ')}
        </span>
      </p>
    )
  }

  function commit(input: HTMLInputElement, key: string, before: number | null, min: number, max: number, digits: number) {
    const text = input.value.replace(',', '.').trim()
    const value = text === '' ? null : Number(Number(text).toFixed(digits))
    if (value === before) return
    if (value === null || (Number.isFinite(value) && value >= min && value <= max)) void save({ [key]: value })
    else input.value = before != null ? String(before) : ''
  }

  function align() {
    const found = supportBearing(feature, editor.features)
    if (found == null) editor.notify(t('plant_feature.kept.no_support'))
    else void save({ espalier_bearing: found })
  }

  return (
    <div className="space-y-2 rounded-xl border border-loam-200 bg-loam-50/60 p-3">
      <p className="inline-flex items-center gap-1.5 font-medium text-loam-900"><Scissors className="h-4 w-4 text-leaf-700" />{t('plant_feature.kept.title')}</p>
      <div className="grid grid-cols-2 gap-2">
        {fields.map(({ key, value, usual }) => (
          <Field key={key} label={t(`plant_feature.kept.${key}`)}>
            <Input
              key={`${feature.properties.id}:${key}:${value ?? ''}`}
              type="number" min={KEPT_RANGE.min} max={KEPT_RANGE.max} step={0.1} inputMode="decimal"
              defaultValue={value ?? ''} placeholder={formatDecimal(usual)}
              onBlur={(e) => commit(e.target, key, value, KEPT_RANGE.min, KEPT_RANGE.max, 2)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
            />
          </Field>
        ))}
      </div>
      <p className="text-sm text-loam-500">{t('plant_feature.kept.hint')}</p>
      {training === 'espalier' && (
        <>
          <Field label={t('plant_feature.kept.bearing')} hint={t('plant_feature.kept.bearing_hint')}>
            <Input
              key={`${feature.properties.id}:bearing:${bearing ?? ''}`}
              type="number" min={0} max={179} step={1} inputMode="numeric" className="w-28"
              defaultValue={bearing ?? ''} placeholder={String(ESPALIER_BEARING)}
              onBlur={(e) => commit(e.target, 'espalier_bearing', bearing, 0, 179, 0)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
            />
          </Field>
          <Button size="sm" variant="secondary" onClick={align}><Magnet className="h-4 w-4" />{t('plant_feature.kept.align')}</Button>
        </>
      )}
      <HandNote tone="leaf">{t(training === 'espalier' ? 'plant_feature.kept.invite_espalier' : 'plant_feature.kept.invite')}</HandNote>
    </div>
  )
}
