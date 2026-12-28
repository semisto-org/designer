import { ShieldAlert } from 'lucide-react'
import { useEffect } from 'react'
import { formatLength, t } from '@/lib/i18n'
import { useDrawingState } from '@/map/drawing/store'
import { useEditor } from '@/map/editor/EditorContext'
import { overheadLine } from '@/map/risks/perimeters'
import { RiskCard } from '@/map/risks/RisksPanel'
import { risksActions, risksOf, useRisks } from '@/map/risks/store'
import { useFallCircle } from '@/map/risks/useFallCircle'
import type { MapFeature } from '@/types'

/**
 * The risks that name this element (« Risques extrêmes »), and for a tree
 * the ground it would reach if it fell, today and once adult, drawn on the
 * map while it is selected; for an overhead line, its strip kept clear.
 */
export default function RiskSection({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const risks = useRisks()
  const hidden = useDrawingState((s) => s.hiddenLayers)
  const networks = editor.canEdit && !hidden.includes('networks')

  useEffect(() => { void risksActions.load(editor.map.id, networks) }, [editor.map.id, networks])

  const items = risksOf(risks.data, feature.properties.id)
  const heights = useFallCircle(feature)
  const line = overheadLine(feature.properties)

  if (!heights && !line && items.length === 0) return null
  const metres = formatLength

  return (
    <section className="space-y-2" aria-labelledby={`risk-section-${feature.properties.id}`}>
      <h3 id={`risk-section-${feature.properties.id}`} className="flex items-center gap-2 text-sm font-semibold text-loam-900">
        <ShieldAlert className="h-4 w-4 text-humus-600" aria-hidden />{t('risks.section.title')}
      </h3>
      {heights && (
        <p className="text-sm text-loam-700">
          {heights.adult != null
            ? t('risks.section.fall_growing', { today: heights.today != null ? metres(heights.today) : t('risks.section.not_planted'), adult: metres(heights.adult) })
            : t('risks.section.fall', { value: metres(heights.today!) })}
        </p>
      )}
      {line && <p className="text-sm text-loam-700">{t('risks.section.corridor', { height: metres(line.heightM), clearance: metres(line.clearanceM) })}</p>}
      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((item) => <RiskCard key={item.key} item={item} />)}
        </ul>
      )}
    </section>
  )
}
