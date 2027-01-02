import type { Map as MapLibreMap } from 'maplibre-gl'
import { isPlannedPlant } from '@/map/scenario'
import { lookOf, SEASONS, spriteOf, type PaintedPlant } from '@/public_maps/garden'
import type { Editor } from '@/map/editor/EditorContext'
import { strataKey } from '@/map/drawing/hidden'
import { isPlant, numberProperty } from '@/map/plants/properties'
import { drawsCrown, plantStrata, speciesStrata } from '@/map/plants/strata'
import { inMoment } from '@/map/time/moment'
import { growingPlant, sizeAtMoment } from '@/map/time/plants'
import type { PlantingState } from '@/types/plants'

// How the studio dresses the editor's map: the plants as the watercolours of
// the time-lapse, the neighbours faded into the page, the outline as a
// pencil line. The layers and their data stay the editor's own (what one
// clicks, moves and exports is unchanged): only their paint is worn.

type Worn = { layer: string; property: string; value: unknown; original: unknown }
const SELECTED = ['get', 'selected']
const PLANTED = ['get', 'planted']
const PAPER = '#fdfbf6'
const PENCIL = '#4a4668'
const WOOD = '#cfa777'
const BUILT = ['all', ['==', ['get', 'layer'], 'structures'], ['==', ['geometry-type'], 'Polygon']]
const PLANT = ['==', ['get', 'layer'], 'plants']

/** What each layer wears in the studio. */
function clothes(simple: boolean): { layer: string; property: string; value: (original: unknown) => unknown }[] {
  return [
    { layer: 'boundary-mask', property: 'fill-color', value: () => PAPER },
    { layer: 'boundary-mask', property: 'fill-opacity', value: () => (simple ? 0.6 : 0.42) },
    { layer: 'boundary-fill', property: 'fill-opacity', value: () => 0 },
    { layer: 'boundary-casing', property: 'line-color', value: () => PAPER },
    { layer: 'boundary-casing', property: 'line-width', value: () => 7 },
    { layer: 'boundary-line', property: 'line-color', value: () => PENCIL },
    { layer: 'boundary-line', property: 'line-width', value: () => 2.5 },
    { layer: 'plant-crowns-shadow', property: 'fill-opacity', value: () => 0.2 },
    // A light wash under the watercolours: they stand out on a dark photo, bare twigs in December too.
    ...(simple ? [{ layer: 'plant-crowns-fill', property: 'fill-color', value: () => PAPER }] : []),
    { layer: 'plant-crowns-fill', property: 'fill-opacity', value: () => (simple ? 0.2 : 0.01) },
    { layer: 'plant-crowns-casing', property: 'line-opacity', value: () => ['case', SELECTED, 0.9, 0] },
    { layer: 'plant-crowns-line', property: 'line-color', value: () => ['case', SELECTED, PENCIL, PAPER] },
    { layer: 'plant-crowns-line', property: 'line-width', value: () => ['case', SELECTED, 3, 1.4] },
    { layer: 'plant-crowns-line', property: 'line-opacity', value: () => ['case', SELECTED, 1, PLANTED, 0, 0.85] },
    ...(['plant-crowns-reach', 'plant-crowns-support'] as const).map((layer) => ({ layer, property: 'fill-opacity', value: (o: unknown) => (simple ? 0 : o) })),
    { layer: 'plant-crowns-reach-line', property: 'line-opacity', value: (o) => (simple ? 0 : o) },
    { layer: 'drawing-crown', property: 'circle-opacity', value: () => 0.01 },
    { layer: 'drawing-crown', property: 'circle-stroke-opacity', value: () => ['case', ['boolean', ['feature-state', 'selected'], false], 0.9, 0] },
    // A plant is its crown now: its point is only a dot at its foot.
    { layer: 'features-point', property: 'circle-radius', value: () => ['interpolate', ['linear'], ['zoom'], 14, ['case', PLANT, 0.8, 3], 20, ['case', PLANT, 2, 9]] },
    { layer: 'features-point', property: 'circle-stroke-width', value: (o) => ['case', PLANT, 0, o ?? 1.5] },
    // The held sun's shadows (map/time/ShadeOverlay) read on a dark photo too.
    { layer: 'time-shade-fill', property: 'fill-opacity', value: () => ['case', ['get', 'bare'], 0.34, 0.5] },
    { layer: 'time-shade-line', property: 'line-opacity', value: () => 0 },
    // What one builds is painted in wood: it stands out on the grass.
    ...(simple ? [
      { layer: 'drawing-fill', property: 'fill-color', value: (o: unknown) => ['case', BUILT, WOOD, o] },
      { layer: 'drawing-fill', property: 'fill-opacity', value: (o: unknown) => ['case', BUILT, 0.9, o] },
    ] : []),
    // The names of the elements as words written on the photo, not as road signs.
    ...(simple ? [
      { layer: 'features-label', property: 'icon-opacity', value: () => 0 },
      { layer: 'features-label', property: 'text-color', value: () => PAPER },
      { layer: 'features-label', property: 'text-halo-color', value: () => '#1f2b1ecc' },
      { layer: 'features-label', property: 'text-halo-width', value: () => 1.6 },
      { layer: 'features-label', property: 'text-halo-blur', value: () => 0.6 },
    ] : []),
    // Close enough to read them, the plants say their names; from afar the picture speaks.
    ...(simple ? ['text-opacity', 'icon-opacity'].map((property) => ({ layer: 'plant-labels-text', property, value: (o: unknown) => ['step', ['zoom'], 0, 19.4, o ?? 1] })) : []),
  ]
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Dresses the map, again each time a style change brings a layer back undressed; the returned function undresses it. */
export function dress(map: MapLibreMap, simple: boolean): () => void {
  const worn = new Map<string, Worn>()
  const apply = () => {
    const photos = simple ? map.getStyle().layers.filter((l) => l.type === 'raster').map((l) => ({ layer: l.id, property: 'raster-brightness-min', value: () => 0.16 })) : []
    for (const { layer, property, value } of [...photos, ...clothes(simple)]) {
      try {
        if (!map.getLayer(layer)) continue
        const key = `${layer} ${property}`
        const current = map.getPaintProperty(layer, property as never)
        const already = worn.get(key)
        if (already && same(current, already.value)) continue
        const next = value(current)
        worn.set(key, { layer, property, value: next, original: current })
        map.setPaintProperty(layer, property as never, next as never)
      } catch {
        // The style is being swapped: its `styledata` brings us back.
      }
    }
  }
  apply()
  map.on('styledata', apply)
  return () => {
    map.off('styledata', apply)
    for (const { layer, property, original } of worn.values()) {
      try {
        if (map.getLayer(layer)) map.setPaintProperty(layer, property as never, original as never)
      } catch {
        // The map is already gone.
      }
    }
  }
}

/** Adult size (m) of a tree or a bush whose species nobody chose yet. */
export const UNNAMED: Record<'tree' | 'shrub', { height: number; spread: number }> = { tree: { height: 5, spread: 4.5 }, shrub: { height: 2, spread: 2 } }
/** Where the size of such a plant is kept until it has a species. */
export const SIZE_HINT = 'size_hint'

const metres = (value: unknown, otherwise: number) => (Number(value) > 0 ? Number(value) : otherwise)
const rotation = (seed: number) => (seed * 37) % 360

/** The plants and the trees already there as watercolours, at the moment shown; bare in winter. */
export function paintedGarden(
  { features, moment, timeline, mode }: Pick<Editor, 'features' | 'moment' | 'timeline' | 'mode'>,
  data: PlantingState | null, winter: boolean, hidden: string[], hiddenStrata: string[],
): PaintedPlant[] {
  const f = winter ? SEASONS.winter : SEASONS.summer
  const painted: PaintedPlant[] = []
  for (const feature of features) {
    const p = feature.properties
    if (feature.geometry.type !== 'Point' || p.status === 'rejected' || hidden.includes(p.layer)) continue
    if (!inMoment(p, moment, timeline.arrival, mode)) continue
    const [lng, lat] = feature.geometry.coordinates
    const seed = p.id * 7919
    if (p.kind === 'existing_tree') {
      const latinName = typeof p.species === 'string' ? p.species : null
      const look = lookOf({ latinName, strata: 'canopy', plantType: 'tree', foliage: null }, p.id)
      painted.push({ lng, lat, sprite: spriteOf(look, f, seed), diameter: metres(p.crown_diameter_m, 6), height: metres(p.height_m, 10), rotation: rotation(seed) })
      continue
    }
    if (!isPlant(feature)) continue
    const species = data?.species[String(numberProperty(feature, 'species_id'))]
    const strata = plantStrata(feature, data)
    if (!species || !strata) {
      const hint = p[SIZE_HINT]
      if (data && (hint === 'tree' || hint === 'shrub')) {
        const size = UNNAMED[hint]
        painted.push({ lng, lat, sprite: spriteOf(hint === 'tree' ? 'pommier' : 'noisetier', f, 0), diameter: size.spread, height: size.height, rotation: rotation(seed), opacity: 0.7 })
      }
      continue
    }
    if (hiddenStrata.includes(strataKey(strata))) continue
    const grows = speciesStrata(feature, data) ?? strata
    const size = sizeAtMoment(feature, growingPlant(feature, data, grows), moment, timeline)
    if (size === null) continue
    const look = lookOf({ latinName: species.latinName, strata, plantType: species.plantType, foliage: species.foliageType }, seed)
    // Not planted yet, today: a young plant inside the dashed ring of its adult size, so the years ahead make it grow.
    const adult = drawsCrown(strata) ? species.crownM : 1
    const young = moment === 'today' && isPlannedPlant(p)
    const spread = young ? Math.max(1.2, adult * 0.3) : size ? size.spread : adult
    // On the way to its adult size, a plant is never smaller than what one can still find on the land.
    painted.push({
      lng, lat, sprite: spriteOf(look, f, seed), diameter: Math.max(0.5, spread), height: size ? size.height : species.heightMaxM ?? 1,
      rotation: rotation(seed), opacity: young ? 0.94 : 1,
    })
  }
  return painted.sort((a, b) => a.height - b.height)
}
