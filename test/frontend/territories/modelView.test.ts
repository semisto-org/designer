import { test } from 'node:test'
import assert from 'node:assert/strict'
import { neighbourhood, summerPhoto } from '../../../app/frontend/territories/modelView.ts'

test('the maquette opens on the latest whole summer photo', () => {
  assert.equal(summerPhoto([
    { key: 'ortho_2026', options: { year: 2026, season: 'spring', default: true } },
    { key: 'ortho_2025_ete', options: { year: 2025, season: 'summer', partial: true } },
    { key: 'ortho_2020_ete', options: { year: 2020, season: 'summer' } },
    { key: 'ortho_2023_ete', options: { year: 2023, season: 'summer' } },
    { key: 'ortho_2023_ete_ir', options: { year: 2023, season: 'summer', infrared_of: 'ortho_2023_ete' } },
  ]), 'ortho_2023_ete')
  assert.equal(summerPhoto([{ key: 'ortho', options: {} }]), null)
})

test('only places close to the commune are named', () => {
  const [ring] = neighbourhood([4, 50, 5, 51]).coordinates
  assert.ok(ring[0][0] < 4 && ring[0][0] > 3.5)
  assert.ok(ring[2][1] > 51 && ring[2][1] < 51.5)
  assert.deepEqual(ring[0], ring[4])
})
