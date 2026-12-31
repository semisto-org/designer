import { useMapActivity } from '@/lib/mapActivity'
import type { KnownIdeas } from './known.ts'

/** What someone else does to an idea, begun, kept, renamed, thrown away, reaches this page as their elements do. */
export function IdeasNews({ mapId, userId, ideas }: { mapId: number; userId: number | null; ideas: KnownIdeas }) {
  useMapActivity(mapId, 'variants', userId, () => void ideas.refresh())
  return null
}
