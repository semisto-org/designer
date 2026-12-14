import type { RegionLayerData } from '@/types'
import { contains, type LngLat, type Pose } from '../plan_images/pose.ts'

/** How far past the photo's last level the map may go before we say so. */
export const OVERZOOM_MARGIN = 0.4

/**
 * The deepest zoom at which the chosen base map is still a real photo, or
 * null when the base is not an aerial photo (a plan) or has no known limit.
 */
export function photoMaxZoom(layers: RegionLayerData[], base: string | null): number | null {
  const layer = layers.find((l) => l.key === base && l.category === 'base')
  if (!layer || layer.group !== 'photos' || layer.maxZoom == null) return null
  return layer.maxZoom
}

/** True once the map shows the photo enlarged past what it holds (blurry). */
export function pastPhotoLimit(zoom: number, maxZoom: number | null): boolean {
  return maxZoom != null && zoom > maxZoom + OVERZOOM_MARGIN
}

/** A plan image laid on the map, as far as the photo limit cares. */
export type LaidImage = Pose & { visible: boolean; opacity: number }

/** Below this opacity a plan image lets the blurry photo show through. */
export const COVERING_OPACITY = 0.5

/**
 * True when something sharper than the aerial photo covers the middle of
 * the view: a drone view shown from « Couches », or a drone photo (or any
 * image) laid as a « Fond de plan » there. Then the photo's limit is not
 * what the person sees, and saying it stops is wrong (Michael, 2026-12-14).
 */
export function sharperFloorAt(center: LngLat, droneViewShown: boolean, images: LaidImage[]): boolean {
  if (droneViewShown) return true
  return images.some((image) => image.visible && image.opacity >= COVERING_OPACITY && contains(image, center))
}
