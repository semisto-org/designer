// The small picture of a stop, for the person who composes: taken from the
// view at the very image it draws, never sent to a client.

import type { ReliefController } from '@/relief/controller'
import { onImage } from '@/relief/renderLoop'

const [WIDTH, HEIGHT] = [232, 156]
/** As many letters as the map keeps of it (Walks::Stop::PICTURE). */
const MOST = 40_000
/** A view that draws nothing (a hidden tab) has no picture. */
const PATIENCE_MS = 1500

export function pictureOf(controller: ReliefController | null): Promise<string | null> {
  const scene = controller?.scene
  if (!scene) return Promise.resolve(null)
  return new Promise((resolve) => {
    const done = (picture: string | null) => { off(); window.clearTimeout(timer); resolve(picture) }
    const off = onImage(() => done(small(scene.renderer.domElement)))
    const timer = window.setTimeout(() => done(null), PATIENCE_MS)
    scene.loop.invalidate()
  })
}

function small(view: HTMLCanvasElement): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const pen = canvas.getContext('2d')
  if (!pen || !view.width) return null
  const scale = Math.max(WIDTH / view.width, HEIGHT / view.height)
  const [w, h] = [view.width * scale, view.height * scale]
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(view, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h)
  for (const quality of [0.72, 0.5, 0.3]) {
    const picture = canvas.toDataURL('image/jpeg', quality)
    if (picture.startsWith('data:image/jpeg') && picture.length < MOST) return picture
  }
  return null
}
