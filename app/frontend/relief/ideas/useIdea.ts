import { useRef } from 'react'
import { sameGrowing } from '@/relief/unchanged'
import type { IdeaLand } from './types.ts'

/** The same land as long as nothing of it changed: what is done in the other idea neither redraws nor recounts this one. */
export function useIdea(read: () => IdeaLand): IdeaLand {
  const kept = useRef<IdeaLand | null>(null)
  const now = read()
  const was = kept.current
  const same = was && was.features.length === now.features.length && was.features.every((one, i) => one === now.features[i]) && sameGrowing(was.growing, now.growing)
  if (!same) kept.current = now
  return kept.current!
}
