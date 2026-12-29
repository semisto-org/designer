// The picture the ground wears: the aerial photograph, up to 4096 pixels wide.
// Handed to the graphics card as an image file, it was decoded while the page
// stood still (0.2 s), then a second time for its thumbnail in the panel. Here
// it is decoded once and apart; the thumbnail is taken from it, and its 60 MB
// go as soon as the graphics card has its own copy.

import * as THREE from 'three'

/** Width of the thumbnail, in pixels. */
const STAMP_WIDTH = 220

/** Older versions of Safari have the function and not its options: there the image file is handed over, as before. */
export function decodesApart(agent = navigator.userAgent, known = typeof createImageBitmap === 'function'): boolean {
  const safari = /^((?!chrome|android).)*safari/i.test(agent) ? Number(agent.match(/Version\/(\d+)/)?.[1] ?? 0) : null
  return known && (safari === null || safari >= 17)
}

async function decode(url: string): Promise<ImageBitmap> {
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`${answer.status} ${url}`)
  // Bottom row first, as a texture is read.
  return createImageBitmap(await answer.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

function stampOf(image: ImageBitmap): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = STAMP_WIDTH
  canvas.height = Math.max(1, Math.round((STAMP_WIDTH * image.height) / image.width))
  const context = canvas.getContext('2d')
  if (!context) return null
  context.imageSmoothingQuality = 'high'
  context.setTransform(1, 0, 0, -1, 0, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.85)
}

/** Gives the texture its picture, and lets go of it once it is on the graphics card. */
function dress(texture: THREE.Texture, image: ImageBitmap) {
  texture.image = image
  texture.onUpdate = () => { if (texture.image === image) image.close() }
  texture.needsUpdate = true
}

export async function loadGroundPicture(url: string): Promise<THREE.Texture> {
  const image = decodesApart() ? await decode(url).catch(() => null) : null
  if (!image) return new THREE.TextureLoader().loadAsync(url)
  const texture = new THREE.Texture()
  texture.flipY = false
  texture.userData = { url, stamp: stampOf(image) }
  dress(texture, image)
  return texture
}

/** Its thumbnail, as a data address; null when the panel has to show the file itself. */
export function groundStamp(texture: THREE.Texture | undefined): string | null {
  return texture?.userData.stamp ?? null
}

/** The graphics card lost its copy: a plain ground meanwhile, then the picture, read again. */
export async function readAgain(texture: THREE.Texture): Promise<void> {
  const { url } = texture.userData as { url?: string }
  if (!url) return
  const plain = document.createElement('canvas')
  plain.width = plain.height = 1
  texture.image = plain
  texture.onUpdate = null
  texture.needsUpdate = true
  const image = await decode(url)
  texture.dispose()
  dress(texture, image)
}
