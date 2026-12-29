import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { developedTarget } from '../../../app/frontend/relief/contactShade.ts'
import { SHOULDER } from '../../../app/frontend/relief/toneCurve.ts'

const three = (file: string) => readFileSync(new URL(`../../../node_modules/three/src/renderers/${file}`, import.meta.url), 'utf8')

test('the image off screen holds what a screen would, in four bytes per pixel', () => {
  const target = developedTarget({ samples: 4 })
  assert.equal(target.texture.internalFormat, 'SRGB8_ALPHA8')
  assert.equal(target.texture.type, THREE.UnsignedByteType)
  assert.equal(target.texture.colorSpace, THREE.LinearSRGBColorSpace)
  assert.equal(target.samples, 4)
  assert.ok(target.depthTexture)
})

// It leans on how three.js treats a headset's image: read again after an upgrade.
test('three.js bends the colours it draws into it, and leaves them in linear light', () => {
  const programs = three('webgl/WebGLPrograms.js')
  assert.match(programs, /currentRenderTarget === null \|\| currentRenderTarget\.isXRRenderTarget === true/)
  const textures = three('webgl/WebGLTextures.js')
  assert.match(textures, /if \( internalFormatName !== null \) \{\s+if \( _gl\[ internalFormatName \] !== undefined \) return _gl\[ internalFormatName \];/)
})

/** The tone curve and its way back (toneCurve.ts), as the graphics card runs them. */
const bend = ([r, g, b]: number[]): number[] => {
  const peak = Math.max(r, g, b)
  if (peak <= SHOULDER) return [r, g, b]
  const room = 1 - SHOULDER
  const bent = 1 - (room * room) / (peak + room - SHOULDER)
  const kept = 1 / (0.15 * (peak - bent) + 1)
  return [r, g, b].map((v) => bent * (1 - kept) + ((v * bent) / peak) * kept)
}
const unbend = (color: number[]): number[] => {
  const bent = Math.min(Math.max(...color), 0.998)
  if (bent <= SHOULDER) return color
  const room = 1 - SHOULDER
  const peak = (room * room) / (1 - bent) - room + SHOULDER
  const kept = 1 / (0.15 * (peak - bent) + 1)
  return color.map((v) => (Math.max((v - bent * (1 - kept)) / kept, 0) * peak) / bent)
}

test('a colour bent by the tone curve comes back as it was', () => {
  for (const color of [[0.2, 0.4, 0.1], [0.72, 0.5, 0.3], [0.95, 0.9, 0.8], [1.6, 1.4, 1.1], [3, 2.8, 2.5]]) {
    unbend(bend(color)).forEach((value, i) => assert.ok(Math.abs(value - color[i]) < 1e-6, `${color} → ${unbend(bend(color))}`))
  }
})
