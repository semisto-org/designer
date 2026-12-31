import { useEffect, useMemo, type RefObject } from 'react'
import type { ReliefController } from '../../controller.ts'
import { Glide } from './glide.ts'

/** The eye that glides over the land while one works on it: a touch of the land stops it at once. */
export function useGlide(controller: RefObject<ReliefController | null>, calm: boolean): Glide {
  const glide = useMemo(() => new Glide(() => controller.current, calm), [controller, calm])
  useEffect(() => {
    const off = (event: Event) => { if (event.target instanceof HTMLCanvasElement) glide.stop() }
    window.addEventListener('pointerdown', off, true)
    window.addEventListener('wheel', off, true)
    return () => { glide.stop(); window.removeEventListener('pointerdown', off, true); window.removeEventListener('wheel', off, true) }
  }, [glide])
  return glide
}
