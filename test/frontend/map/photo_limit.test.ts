import { test } from 'node:test'
import assert from 'node:assert/strict'
import { type LaidImage, pastPhotoLimit, photoMaxZoom, sharperFloorAt } from '../../../app/frontend/map/data/photoLimit.ts'
import type { RegionLayerData } from '../../../app/frontend/types/index.ts'

const layer = (key: string, group: string, maxZoom: number | null, category: 'base' | 'overlay' = 'base') =>
  ({ key, group, maxZoom, category }) as RegionLayerData
const layers = [layer('ortho', 'photos', 19), layer('plan_ign', 'plan', 19), layer('ombrage', 'terrain', 18, 'overlay')]

test('only an aerial photo base map has a limit', () => {
  assert.equal(photoMaxZoom(layers, 'ortho'), 19)
  assert.equal(photoMaxZoom(layers, 'plan_ign'), null)
  assert.equal(photoMaxZoom(layers, 'ombrage'), null)
  assert.equal(photoMaxZoom(layers, null), null)
  assert.equal(photoMaxZoom([layer('ortho', 'photos', null)], 'ortho'), null)
})

test('a little past the last level is fine, clearly past it is blurry', () => {
  assert.equal(pastPhotoLimit(19, 19), false)
  assert.equal(pastPhotoLimit(19.3, 19), false)
  assert.equal(pastPhotoLimit(20, 19), true)
  assert.equal(pastPhotoLimit(22, null), false)
})

const image = (over: Partial<LaidImage> = {}): LaidImage =>
  ({ centerLng: 4.9, centerLat: 50.3, widthM: 100, rotation: 0, aspect: 1, visible: true, opacity: 1, ...over })

test('a drone view or a plan image under the view is sharper than the photo', () => {
  const center: [number, number] = [4.9, 50.3]
  assert.equal(sharperFloorAt(center, false, []), false)
  assert.equal(sharperFloorAt(center, true, []), true)
  assert.equal(sharperFloorAt(center, false, [image()]), true)
  assert.equal(sharperFloorAt(center, false, [image({ visible: false })]), false)
  assert.equal(sharperFloorAt(center, false, [image({ opacity: 0.3 })]), false)
  assert.equal(sharperFloorAt([4.91, 50.3], false, [image()]), false)
})
