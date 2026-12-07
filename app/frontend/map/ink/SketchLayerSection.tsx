import { useEffect, useState } from 'react'
import { Field, Select } from '@/components/ui/Field'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { ownProperties } from '@/map/plants/properties'
import type { MapFeature } from '@/types'
import { sketchLayers, useSketchLayers } from './sketchLayers'

const NEW = 'new'

/**
 * Inspector section « Calque de croquis »: which named sheet a sketch is
 * on, and moving it to another one (or to a new sheet), as asked by Chris
 * (2026-12-07): a stroke must not stay lost « in the notes ».
 */
export default function SketchLayerSection({ feature }: { feature: MapFeature }) {
  const editor = useEditor()
  const layers = useSketchLayers((s) => s.layers)
  const current = Number(feature.properties.sketch_layer_id) || null
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    void sketchLayers.load(editor.map.id)
  }, [editor.map.id])

  async function move(value: string) {
    setSaving(true)
    try {
      const target = value === NEW
        ? await sketchLayers.create(t('ink.layers.default_name', { number: layers.length + 1 }))
        : layers.find((l) => String(l.id) === value) ?? null
      if (!target || target.id === current) return
      await editor.updateFeature(feature.properties.id, { properties: { ...ownProperties(feature), sketch_layer_id: target.id } })
      // The sheet it went to shows, so the sketch stays in view.
      if (sketchLayers.isHidden(target.id)) sketchLayers.toggleHidden(target.id)
      editor.notify(t('ink.layers.moved', { name: target.name }))
    } catch (error) {
      editor.notify((error as Error).message || t('ink.layers.error'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Field label={t('ink.layers.section')} hint={t('ink.layers.section_hint')}>
      <Select value={current ? String(current) : ''} disabled={!editor.canEdit || saving} onChange={(e) => void move(e.target.value)}>
        {!current && <option value="">{t('ink.layers.earlier')}</option>}
        {layers.map((layer) => <option key={layer.id} value={String(layer.id)}>{layer.name}</option>)}
        {editor.canEdit && <option value={NEW}>{t('ink.layers.new')}</option>}
      </Select>
    </Field>
  )
}
