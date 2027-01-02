import { useRef } from 'react'
import { sameGrowing } from '@/relief/unchanged'
import type { IdeaLand } from './types.ts'

/** Whether nothing of a land changed. */
export const sameLand = (was: IdeaLand, now: IdeaLand): boolean =>
  was.features.length === now.features.length && was.features.every((one, i) => one === now.features[i]) && sameGrowing(was.growing, now.growing)

/** The same land as long as nothing of it changed: what is done in the other idea neither redraws nor recounts this one. */
export function useIdea(read: () => IdeaLand): IdeaLand {
  const kept = useRef<IdeaLand | null>(null)
  const now = read()
  if (!kept.current || !sameLand(kept.current, now)) kept.current = now
  return kept.current
}
