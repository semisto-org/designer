import type { LineString, MultiLineString } from 'geojson'
import { t } from '@/lib/i18n'
import { elementFor } from '@/map/drawing/catalog'
import { saveFeature } from '@/map/drawing/save'
import type { Editor } from '@/map/editor/EditorContext'
import { ownProperties } from '@/map/plants/properties'
import type { MapFeature } from '@/types'
import { strokeGeometry } from './convertGeometry.ts'
import { linesOf, strokesOf, withoutStroke, WHITE_INK } from './stroke.ts'

/**
 * A hand-drawn stroke made into an element of the plan: the stroke's centre
 * line, simplified to the points that carry its shape (within a few
 * centimetres), becomes a hedge, a path, a free zone or a pond, which the
 * designer then sets in its card. The stroke leaves the sketch.
 */
export const CONVERSIONS = ['hedge', 'path', 'zone', 'pond'] as const
export type Conversion = (typeof CONVERSIONS)[number]

const TARGETS: Record<Conversion, { layer: string; kind: string; surface: boolean }> = {
  hedge: { layer: 'structures', kind: 'hedge', surface: false },
  path: { layer: 'access', kind: 'path', surface: false },
  zone: { layer: 'drawings', kind: 'zone', surface: true },
  pond: { layer: 'water', kind: 'pond', surface: true },
}

export async function convertStroke(editor: Editor, sketch: MapFeature, index: number, conversion: Conversion): Promise<MapFeature | null> {
  const target = TARGETS[conversion]
  const geometry = sketch.geometry as LineString | MultiLineString
  const lines = linesOf(geometry)
  const line = lines[index]
  if (!line) return null
  const shape = strokeGeometry(line, target.surface)
  if (!shape) return null
  const spec = elementFor(target.kind)
  const ink = typeof sketch.properties.style?.color === 'string' ? sketch.properties.style.color : null
  const planned = editor.mode === 'project'
  const feature = await editor.createFeature({
    layer: target.layer as never,
    kind: target.kind,
    geometry: shape,
    properties: { ...(spec?.defaults ?? {}), ...(conversion === 'zone' ? { rounded: true } : {}), ...(planned && conversion !== 'zone' ? { planned: true } : {}) },
    // A free zone keeps the ink it was drawn with (white would vanish on a light map).
    ...(conversion === 'zone' && ink && ink.toLowerCase() !== WHITE_INK ? { style: { color: ink } } : {}),
  })
  const rest = withoutStroke(geometry, strokesOf(sketch.properties, lines.length), index)
  if (!rest) await editor.deleteFeature(sketch.properties.id)
  else await saveFeature(editor, sketch.properties.id, { geometry: rest.geometry, properties: { ...ownProperties(sketch), ...(rest.strokes ? { strokes: rest.strokes } : {}) } })
  editor.select(feature.properties.id)
  const points = shape.type === 'Polygon' ? shape.coordinates[0].length - 1 : (shape as LineString).coordinates.length
  editor.notify(t('ink.convert.done', { kind: t(`editor.kinds.${target.kind}`), from: line.length, to: points }))
  return feature
}
