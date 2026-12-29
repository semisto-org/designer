import { area as turfArea } from '@turf/turf'
import { useState } from 'react'
import type { MultiPolygon } from 'geojson'
import { Button } from '@/components/ui/Button'
import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import type { MapData } from '@/types'

/** An empty page: « Fais le tour de chez toi », the one thing to do before anything else. */
export function Outline() {
  const editor = useEditor()
  const [saving, setSaving] = useState(false)
  if (editor.drawing || editor.activePanel) return null
  const walk = async () => {
    const geometry = await editor.draw('polygon')
    if (geometry?.type !== 'Polygon' || turfArea({ type: 'Feature', geometry, properties: {} }) < 1) return
    setSaving(true)
    try {
      const boundary: MultiPolygon = { type: 'MultiPolygon', coordinates: [geometry.coordinates] }
      const { map } = await api<{ map: MapData }>(`/maps/${editor.map.id}`, { method: 'PATCH', body: { map: { boundary } } })
      editor.setMap(map)
      editor.notify(t('studio.outline.done'))
    } catch (error) {
      editor.notify((error as Error).message, 'error')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="pointer-events-none absolute inset-0 z-[15] grid place-items-center p-6">
      <section className="studio-card pointer-events-auto max-w-md text-center">
        <h2 className="font-serif text-3xl leading-tight text-prune-800">{t('studio.outline.title')}</h2>
        <p className="mt-2 text-base leading-relaxed text-loam-800">{t('studio.outline.body')}</p>
        <div className="mt-5 flex flex-col items-center gap-1">
          <Button size="lg" disabled={saving} onClick={() => void walk()}>{t('studio.outline.start')}</Button>
          <Button variant="ghost" className="min-h-11" onClick={() => editor.openPanel('terrain')}>{t('studio.outline.other')}</Button>
        </div>
      </section>
    </div>
  )
}
