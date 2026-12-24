import { api } from '@/lib/api'
import type { ReliefOverview, TerrainGridData } from '@/types/relief'

/** The map's imported relief, or null when there is none yet (or no right to it). */
export async function terrainGrid(mapId: number): Promise<TerrainGridData | null> {
  try {
    const overview = await api<ReliefOverview>(`/maps/${mapId}/terrain`)
    return overview.available && overview.terrain?.status === 'ready' ? overview.terrainGrid : null
  } catch {
    return null
  }
}
