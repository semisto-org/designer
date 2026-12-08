import { router, usePage } from '@inertiajs/react'
import type { GeoJSONSource } from 'maplibre-gl'
import { Camera, CheckCircle2, FileText, ListPlus, MessageCircle, PencilLine, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { localeTag } from '@/lib/locale'
import { useEditor } from '@/map/editor/EditorContext'
import { focusStore } from '@/map/focus/store'

export type SinceVisit = {
  since: string
  people: { id: number; name: string }[]
  added: number[]
  changed: number[]
  removed: number
  photos: number
  documents: number
  tasksAdded: number
  tasksDone: number
  messages: number
}

const SOURCE = 'since-visit'
const FILL = 'since-visit-fill'
const LINE = 'since-visit-line'
const POINT = 'since-visit-point'
// Mangue (humus-500): « something new here », apart from the people's colours.
const COLOR = getComputedStyle(document.documentElement).getPropertyValue('--color-humus-500').trim() || 'orange'

/**
 * « Ce qui a changé depuis ta visite » : coming back to a map, what the
 * others did meanwhile (MapChanges), said in one card, and the new or
 * changed elements lit on the map until the card is closed.
 */
export default function SinceVisitOverlay() {
  const editor = useEditor()
  const { instance, features } = editor
  const { props } = usePage<{ sinceVisit?: SinceVisit | null; welcome?: unknown }>()
  const since = props.sinceVisit ?? null
  const [open, setOpen] = useState(since != null && !props.welcome)

  const ids = new Set([...(since?.added ?? []), ...(since?.changed ?? [])])
  const lit = open ? features.filter((f) => ids.has(f.properties.id)) : []
  const key = lit.map((f) => `${f.properties.id}:${f.properties.lockVersion}`).join('|')

  useEffect(() => {
    if (lit.length === 0) return
    const data = { type: 'FeatureCollection' as const, features: lit.map((f) => ({ type: 'Feature' as const, geometry: f.geometry, properties: {} })) }
    const existing = instance.getSource(SOURCE) as GeoJSONSource | undefined
    if (existing) existing.setData(data)
    else {
      instance.addSource(SOURCE, { type: 'geojson', data })
      instance.addLayer({ id: FILL, type: 'fill', source: SOURCE, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': COLOR, 'fill-opacity': 0.12 } })
      instance.addLayer({ id: LINE, type: 'line', source: SOURCE, filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': COLOR, 'line-width': 5, 'line-opacity': 0.75, 'line-blur': 1 } })
      instance.addLayer({ id: POINT, type: 'circle', source: SOURCE, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 11, 'circle-color': 'transparent', 'circle-stroke-color': COLOR, 'circle-stroke-width': 3 } })
    }
    return () => {
      for (const id of [POINT, LINE, FILL]) if (instance.getLayer(id)) instance.removeLayer(id)
      if (instance.getSource(SOURCE)) instance.removeSource(SOURCE)
    }
  }, [instance, key])

  if (!since || !open) return null

  const when = new Date(since.since).toLocaleDateString(localeTag(), { weekday: 'long', day: 'numeric', month: 'long' })
  const names = since.people.map((p) => p.name.split(' ')[0])
  const who = names.length === 0 ? t('since_visit.someone') : names.join(', ')
  // The rest of the map fades (map/focus): what changed is all one sees, until « Tout réafficher ».
  const show = () => {
    if (lit.length === 0) return
    focusStore.set({ ids: lit.map((f) => f.properties.id), label: t('since_visit.focus_label', { date: when }), strength: 'dim' })
    setOpen(false)
  }
  const view = (path: string) => router.visit(`/maps/${editor.map.id}/${path}`)

  return (
    <div className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center px-4">
      <section aria-labelledby="since-visit-title" className="pointer-events-auto w-full max-w-md rounded-2xl bg-white p-4 shadow-lg ring-1 ring-loam-900/10">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="since-visit-title" className="text-xl">{t('since_visit.title', { date: when })}</h2>
            <p className="mt-0.5 text-sm text-loam-600">{t('since_visit.who', { names: who, count: Math.max(1, names.length) })}</p>
          </div>
          <IconButton size="sm" label={t('since_visit.close')} onClick={() => setOpen(false)}><X /></IconButton>
        </div>
        <ul className="mt-3 text-sm text-loam-800">
          <Line icon={<Plus />} count={since.added.length} k="added" />
          <Line icon={<PencilLine />} count={since.changed.length} k="changed" />
          <Line icon={<Trash2 />} count={since.removed} k="removed" />
          <Line icon={<Camera />} count={since.photos} k="photos" onClick={() => view('photos')} />
          <Line icon={<FileText />} count={since.documents} k="documents" onClick={() => view('documents')} />
          <Line icon={<ListPlus />} count={since.tasksAdded} k="tasks_added" onClick={() => view('tasks')} />
          <Line icon={<CheckCircle2 />} count={since.tasksDone} k="tasks_done" onClick={() => view('tasks')} />
          <Line icon={<MessageCircle />} count={since.messages} k="messages" onClick={() => editor.openPanel('discussions')} />
        </ul>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>{t('since_visit.close')}</Button>
          {lit.length > 0 && <Button size="sm" onClick={show}>{t('since_visit.show')}</Button>}
        </div>
      </section>
    </div>
  )
}

function Line({ icon, count, k, onClick }: { icon: ReactNode; count: number; k: string; onClick?: () => void }) {
  if (count === 0) return null
  const text = t(`since_visit.lines.${k}`, { count })
  return (
    <li className="[&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 [&_svg]:text-humus-600">
      {onClick ? (
        <Button variant="ghost" size="sm" className="-mx-3 font-normal" onClick={onClick}>{icon}{text}</Button>
      ) : (
        <span className="flex items-center gap-1.5 py-1.5">{icon}{text}</span>
      )}
    </li>
  )
}
