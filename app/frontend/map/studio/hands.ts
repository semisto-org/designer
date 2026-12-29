import { api } from '@/lib/api'
import { t } from '@/lib/i18n'
import { elementFor, storedProperties } from '@/map/drawing/catalog'
import { saveFeature } from '@/map/drawing/save'
import { drawingStore, requestElement, revealForDrawing } from '@/map/drawing/store'
import type { Editor } from '@/map/editor/EditorContext'
import { plantPeek } from '@/map/plants/peek'
import { canBePlanned } from '@/map/scenario'
import type { TaskData, TaskListData } from '@/tasks/types'
import type { MapFeature } from '@/types'
import { SIZE_HINT } from './dress'
import { openOnly, studioStore, type PlantInHand } from './store'

/** Puts down whatever is being drawn or shown, before taking something else. */
export function emptyHands(editor: Editor) {
  openOnly({})
  if (studioStore.get().plant) studioStore.set({ plant: null })
  if (editor.drawing) editor.cancelDraw()
  drawingStore.set({ tool: null })
  plantPeek.close()
}

/** One thing of the library in hand: the drawing tools take it from there. An idea, unless one is surveying the land. */
export function takeElement(editor: Editor, kind: string) {
  emptyHands(editor)
  editor.select(null)
  const spec = elementFor(kind)
  if (spec) requestElement(kind, editor.mode === 'project' && canBePlanned(spec.layer, spec.kind))
}

type Named = { id: number; varietyId?: number | null; name: string }

/** A tree or a bush in hand: first where, then which one. `species`: already chosen (from the finder). */
export async function takePlant(editor: Editor, size: PlantInHand['size'], species?: Named) {
  emptyHands(editor)
  editor.select(null)
  const inHand: PlantInHand = { size, at: null }
  studioStore.set({ plant: inHand })
  // What was being drawn gives way first.
  await Promise.resolve()
  const geometry = await editor.draw('point')
  // Something else was taken meanwhile.
  if (studioStore.get().plant !== inHand) return
  if (geometry?.type !== 'Point') return void studioStore.set({ plant: null })
  const at = geometry.coordinates as [number, number]
  if (species) await plantIt(editor, { size, at }, species)
  else studioStore.set({ plant: { size, at } })
}

/** Puts the plant in hand on the map, with its species or without one yet. */
export async function plantIt(editor: Editor, { size, at, featureId }: PlantInHand, species: Named | null): Promise<MapFeature | null> {
  if (!at) return null
  if (featureId != null) return nameIt(editor, featureId, species)
  revealForDrawing('plants')
  try {
    const feature = await editor.createFeature({
      layer: 'plants', kind: 'plant', geometry: { type: 'Point', coordinates: at },
      properties: species ? { species_id: species.id, ...(species.varietyId ? { variety_id: species.varietyId } : {}) } : { [SIZE_HINT]: size },
    })
    studioStore.set({ plant: null })
    const name = species?.name ?? (size === 'tree' ? t('studio.crate.tree') : t('studio.crate.shrub'))
    editor.notify(t('studio.plant.placed', { name }), 'info', { label: t('studio.see.go'), run: () => void goAndSee(editor, feature, name) })
    return feature
  } catch (error) {
    editor.notify((error as Error).message, 'error')
    return null
  }
}

/** Another species for a plant already down (or its first one): the place, the notes and the photos stay. */
async function nameIt(editor: Editor, id: number, species: Named | null): Promise<MapFeature | null> {
  const feature = editor.features.find((f) => f.properties.id === id)
  studioStore.set({ plant: null })
  if (!feature || !species) return null
  const { [SIZE_HINT]: _hint, variety_id: _variety, ...rest } = storedProperties(feature)
  const saved = await saveFeature(editor, id, { properties: { ...rest, species_id: species.id, ...(species.varietyId ? { variety_id: species.varietyId } : {}) } })
  if (saved) editor.select(id)
  return saved
}

/** « Aller voir l'endroit »: a task about this element, which « Dehors » keeps for the next walk. */
export async function goAndSee(editor: Editor, feature: MapFeature, name: string) {
  const base = `/maps/${editor.map.id}/tasks`
  const id = Number(feature.properties.id)
  try {
    const { tasks, lists } = await api<{ tasks: TaskData[]; lists: TaskListData[] }>(`${base}.json?feature_id=${id}`)
    if (!tasks.some((task) => !task.completedAt)) {
      const list = lists[0]
      if (!list) return editor.notify(t('studio.see.no_list'), 'error')
      await api(base, { method: 'POST', body: { task: { task_list_id: list.id, title: t('studio.see.task', { name }), feature_ids: [id] } } })
    }
    studioStore.set({ outings: studioStore.get().outings + 1 })
    editor.notify(t('studio.see.noted'), 'info', { label: t('studio.outside.title'), run: () => openOnly({ outsideOpen: true }) })
  } catch (error) {
    editor.notify((error as Error).message, 'error')
  }
}
