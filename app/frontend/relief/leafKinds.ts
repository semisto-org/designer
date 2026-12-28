// What a species' leaves, flowers and fruits look like up close, for the
// plants drawn branch by branch in the 3D view (livingModels.ts). A genus is
// enough to tell an oak's lobed leaf from a walnut's leaflets; a genus no
// table knows takes the usual leaf of its form and of the texture on its
// sheet. From Semisto's own reading of the plants of its gardens; nothing
// here is a botanical value, so none of it is shown as one.

import type { PlantLookTraits } from './plantLook.ts'

export type LeafKind =
  | 'oval' | 'round' | 'lance' | 'willow' | 'pinnate' | 'palm' | 'lobed' | 'tiny' | 'trefoil'
  | 'needle' | 'scale' | 'blade' | 'big' | 'fern' | 'herb'
export type FlowerKind = 'blossom' | 'umbel' | 'catkin' | 'daisy' | 'spike'
/** Fruits big enough to be seen one by one, or a cluster. */
export type FruitKind = 'ball' | 'berries'

/** `{ kind: 'genus genus …' }` as a genus → kind table. */
function byGenus<K extends string>(lists: Partial<Record<K, string>>): ReadonlyMap<string, K> {
  const table = new Map<string, K>()
  for (const [kind, genera] of Object.entries(lists) as [K, string][]) for (const genus of genera.split(/\s+/)) table.set(genus, kind)
  return table
}

const LEAVES = byGenus<LeafKind>({
  oval: 'malus pyrus prunus cydonia amelanchier aronia diospyros asimina cornus elaeagnus populus betula fagus carpinus ulmus zelkova celtis viburnum lonicera euonymus rosa magnolia laurus ligustrum chaenomeles citrus actinidia schisandra akebia ziziphus',
  round: 'corylus tilia alnus mespilus catalpa paulownia cercis morus hydrangea tropaeolum viola ginkgo hedera',
  lance: 'castanea photinia arbutus eriobotrya nerium',
  willow: 'salix hippophae olea lavandula rosmarinus artemisia lycium buddleja helichrysum',
  pinnate: 'juglans carya fraxinus robinia gleditsia sorbus sambucus albizia ailanthus koelreuteria caragana colutea toona zanthoxylum wisteria campsis glycyrrhiza pterocarya rhus amorpha indigofera',
  palm: 'acer ficus vitis ribes platanus liquidambar humulus aesculus crambe parthenocissus',
  lobed: 'quercus crataegus',
  tiny: 'buxus thymus vaccinium berberis cotoneaster calluna erica teucrium satureja pyracantha myrtus ugni gaultheria sedum galium stellaria glechoma vinca ajuga lysimachia',
  trefoil: 'fragaria rubus trifolium medicago cytisus laburnum duchesnea waldsteinia potentilla geum lotus oxalis phaseolus vicia lathyrus lupinus',
  needle: 'abies picea pinus larix pseudotsuga cedrus taxus metasequoia sequoia taxodium cryptomeria juniperus araucaria',
  scale: 'thuja chamaecyparis cupressus sequoiadendron tamarix',
  blade: 'allium carex festuca miscanthus stipa iris narcissus hemerocallis crocus galanthus luzula juncus typha phalaris molinia panicum secale triticum avena zea phyllostachys fargesia bambusa asphodelus camassia muscari tulipa acorus schoenoplectus phragmites deschampsia pennisetum',
  big: 'rheum symphytum petasites gunnera inula cynara hosta bergenia rumex brassica beta spinacia lactuca verbascum arctium cucurbita nymphaea armoracia pulmonaria telekia borago cichorium alchemilla',
  fern: 'dryopteris matteuccia polystichum athyrium osmunda polypodium blechnum foeniculum achillea daucus anethum tanacetum myrrhis chaerophyllum anthriscus asparagus phacelia pastinaca',
})

const FLOWERS = byGenus<FlowerKind>({
  catkin: 'corylus betula castanea quercus juglans carya alnus salix populus carpinus fagus morus pterocarya tilia acer fraxinus',
  umbel: 'sambucus viburnum cornus sorbus aronia crataegus photinia pyracantha euonymus hydrangea achillea daucus anethum foeniculum myrrhis chaerophyllum anthriscus pastinaca allium sedum crambe ribes elaeagnus tanacetum',
  spike: 'lavandula mentha salvia lupinus buddleja aesculus robinia wisteria rosmarinus agastache nepeta stachys ajuga verbascum rheum rumex amorpha thymus satureja hyssopus digitalis lysimachia muscari camassia indigofera astilbe persicaria carex miscanthus phragmites typha',
  blossom: 'malus pyrus prunus cydonia mespilus amelanchier rosa rubus chaenomeles magnolia fragaria potentilla geranium citrus campsis',
})

const FRUITS = byGenus<FruitKind>({
  ball: 'malus pyrus prunus cydonia mespilus juglans carya castanea diospyros asimina ficus citrus corylus aesculus eriobotrya olea fragaria cucurbita solanum actinidia ziziphus rosa',
})

/** The genus of a latin name (« × Sorbopyrus » and « Malus domestica 'Reinette' » alike), lower case, or null. */
export function genusOf(latinName: string | null | undefined): string | null {
  return latinName?.toLowerCase().split(/\s+/).find((word) => word.length > 1 && word !== '×' && word !== 'x')?.replace(/^×/, '') ?? null
}

type Leafy = { genus?: string | null; form: 'tree' | 'bush' | 'clump' | 'mat' | 'climber'; crownForm?: string | null; look?: PlantLookTraits }

export function leafKindOf(plant: Leafy): LeafKind {
  const known = plant.genus ? LEAVES.get(plant.genus) : undefined
  if (known) return known
  const texture = plant.look?.leafTexture
  if (plant.form === 'tree' && plant.crownForm === 'conical') return 'needle'
  if (plant.form === 'tree' && plant.crownForm === 'columnar') return 'scale'
  if (plant.form === 'mat') return texture === 'coarse' ? 'round' : 'tiny'
  if (plant.form === 'clump') return texture === 'coarse' ? 'big' : texture === 'fine' ? 'fern' : 'herb'
  return texture === 'coarse' ? 'round' : texture === 'fine' && plant.form === 'bush' ? 'tiny' : 'oval'
}

export function flowerKindOf(plant: Leafy): FlowerKind {
  return (plant.genus && FLOWERS.get(plant.genus)) || (plant.form === 'clump' || plant.form === 'mat' ? 'daisy' : 'blossom')
}

export function fruitKindOf(plant: Leafy): FruitKind {
  return (plant.genus && FRUITS.get(plant.genus)) || 'berries'
}
