import type { Map as MapLibreMap } from 'maplibre-gl'
import { downscaleImage } from '@/lib/image'
import { t } from '@/lib/i18n'
import { initialPose, toLocal } from '@/map/plan_images/pose'
import { type PlanImage, planImagesStore } from '@/map/plan_images/store'

// Same rules as the server (PlanImage::CONTENT_TYPES, MAX_BYTES).
export const PLAN_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const PLAN_IMAGE_MAX_MEGABYTES = 30
const MAX_BYTES = PLAN_IMAGE_MAX_MEGABYTES * 1024 * 1024
/** The longest sides tried for an image over the limit (`shrink`), largest first. */
const SHRUNK_SIDES = [8192, 6144, 4096]

/** Width / height of an image file, read in the browser. */
function aspectOf(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      if (image.naturalWidth && image.naturalHeight) resolve(image.naturalWidth / image.naturalHeight)
      else reject(new Error('empty'))
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('unreadable'))
    }
    image.src = url
  })
}

async function shrunk(file: File): Promise<File> {
  for (const side of SHRUNK_SIDES) {
    const smaller = await downscaleImage(file, side)
    if (smaller.size <= MAX_BYTES) return smaller
  }
  return file
}

type Options = {
  name?: string
  /** An image over the limit is made smaller in the browser instead of refused (an assembled drone photo). */
  shrink?: boolean
  /** Where to lay it; the middle of the view otherwise. */
  center?: [number, number]
}

/**
 * Lays an image on the map as a « fond de plan », half as wide as the view,
 * north up, ready to be placed by hand. Throws an Error whose message can be
 * shown as it is.
 */
export async function importPlanImage(original: File, map: MapLibreMap, { name, shrink = false, center }: Options = {}): Promise<PlanImage> {
  if (!PLAN_IMAGE_TYPES.includes(original.type)) throw new Error(t('plan_images.not_an_image', { name: original.name }))
  const file = shrink && original.size > MAX_BYTES ? await shrunk(original) : original
  if (file.size > MAX_BYTES) throw new Error(t('plan_images.too_large', { name: original.name, max: PLAN_IMAGE_MAX_MEGABYTES }))
  const aspect = await aspectOf(file).catch(() => { throw new Error(t('plan_images.unreadable', { name: original.name })) })

  const view = map.getCenter()
  const bounds = map.getBounds()
  const origin = { centerLng: view.lng, centerLat: view.lat }
  const viewWidth = Math.abs(toLocal(origin, [bounds.getEast(), view.lat])[0] - toLocal(origin, [bounds.getWest(), view.lat])[0])
  const viewHeight = Math.abs(toLocal(origin, [view.lng, bounds.getNorth()])[1] - toLocal(origin, [view.lng, bounds.getSouth()])[1])
  const pose = initialPose(center ?? [view.lng, view.lat], viewWidth, viewHeight, aspect)

  const form = new FormData()
  form.append('plan_image[image]', file)
  form.append('plan_image[name]', (name ?? file.name.replace(/\.[^.]+$/, '')).slice(0, 80) || file.name)
  form.append('plan_image[center_lng]', String(pose.centerLng))
  form.append('plan_image[center_lat]', String(pose.centerLat))
  form.append('plan_image[width_m]', String(pose.widthM))
  form.append('plan_image[rotation]', '0')
  form.append('plan_image[aspect]', String(pose.aspect))
  return planImagesStore.create(form)
}
