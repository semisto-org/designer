import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { gridNormals } from '../../../app/frontend/relief/gridNormals.ts'
import { cutTiles, tileIndices } from '../../../app/frontend/relief/terrainTiles.ts'

test('the normals of the grid are those three.js reads from the triangles', () => {
  const [cols, rows] = [41, 35]
  const positions = new Float32Array(cols * rows * 3)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    positions.set([c * 1.5 - 30, Math.sin(c / 3) * 4 + Math.cos(r / 5) * 3 + (c > 20 && r > 18 ? 6 : 0), r * 1.5 - 25.5], (r * cols + c) * 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(new THREE.BufferAttribute(tileIndices(cutTiles(cols, rows)), 1))
  geometry.computeVertexNormals()
  const theirs = geometry.attributes.normal.array
  // Whatever was there before.
  const ours = gridNormals(positions, cols, rows, new Float32Array(cols * rows * 3).fill(7))
  let worst = 0
  for (let i = 0; i < ours.length; i++) worst = Math.max(worst, Math.abs(ours[i] - theirs[i]))
  assert.ok(worst < 1e-5, `${worst}`)
})
