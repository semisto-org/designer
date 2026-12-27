import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

const PICTURES = 'app/frontend/map/drawing/pictures'
type Spec = { pickable?: boolean }
const layers = parse(readFileSync('config/map_elements.yml', 'utf8')).layers as Record<string, { elements: Record<string, Spec> }>
const kinds = Object.values(layers).flatMap(({ elements }) => Object.entries(elements).filter(([, spec]) => spec.pickable !== false).map(([kind]) => kind))

test('every element of the library has its picture (node script/element_pictures.mjs <kind>)', () => {
  assert.deepEqual(kinds.filter((kind) => !existsSync(`${PICTURES}/${kind}.webp`)), [])
})

test('no picture is left behind, and each stays light enough for a phone on the land', () => {
  const files = readdirSync(PICTURES)
  assert.deepEqual(files.filter((file) => !kinds.includes(file.replace(/\.webp$/, ''))), [])
  assert.deepEqual(files.filter((file) => statSync(`${PICTURES}/${file}`).size > 20_000), [])
})
