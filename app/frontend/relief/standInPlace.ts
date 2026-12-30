// A tree on the land is seen twice: by the plane, as a mound in the surface
// model, and by the person, who drew it. The drawn one takes the place of its
// own image, instead of standing with its foot in it. Pure, tested.
import { managedSize, type GrowingPlantsData, type ScenePlant } from './growth.ts'

type Lattice = { cols: number; rows: number; cell: number }

/** The plants drawn as already there: the trees and the hedges the plane saw too. */
export function alreadyThere(data: GrowingPlantsData | null | undefined, plants: readonly ScenePlant[]): ScenePlant[] {
  if (!data) return []
  return plants.filter((p) => (p.plant != null && data.plants[p.plant]?.existing) || (p.hedge && data.hedges?.[p.hedge[0]]?.kind === 'existing_hedge'))
}

/**
 * The cells whose mound gives way: under each crown, and the cell and a half
 * around it that the surface model blurs. Null when nothing does.
 */
export function givingWay({ cols, rows, cell }: Lattice, plants: readonly ScenePlant[]): Uint8Array | null {
  let mask: Uint8Array | null = null
  for (const plant of plants) {
    const reach = (plant.measured?.spread ?? managedSize(plant).spread) / 2 + 1.5 * cell
    const [c0, c1] = [Math.max(0, Math.ceil((plant.x - reach) / cell)), Math.min(cols - 1, Math.floor((plant.x + reach) / cell))]
    const [r0, r1] = [Math.max(0, Math.ceil((plant.y - reach) / cell)), Math.min(rows - 1, Math.floor((plant.y + reach) / cell))]
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if ((c * cell - plant.x) ** 2 + (r * cell - plant.y) ** 2 > reach * reach) continue
        mask ||= new Uint8Array(cols * rows)
        mask[r * cols + c] = 1
      }
    }
  }
  return mask
}

/** The same cells give way: nothing to redraw. */
export function sameCells(a: Uint8Array | null, b: Uint8Array | null): boolean {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  return a.every((v, i) => v === b[i])
}
