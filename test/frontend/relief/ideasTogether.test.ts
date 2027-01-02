import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ReliefController } from '../../../app/frontend/relief/controller.ts'
import { together } from '../../../app/frontend/relief/ideas/together.ts'

/** Answers to every method by writing down what it was asked. */
class Land {
  asked: string[] = []
  view = { year: 0 }
}
for (const name of ['setPlantYear', 'setPlantMonth', 'setPlantsOn', 'setPlantDetail', 'setPlantDots', 'setPlantStrataColors', 'setSun', 'setNight', 'setColdAir', 'setColdNight', 'setRain', 'setDig', 'play', 'pause', 'resetRain', 'setParticles', 'setBase', 'setDroneView', 'setExaggeration', 'setContour', 'setOverlay', 'setBuildings', 'setRoads', 'setSurface', 'setXray', 'setBoundary', 'setFeatures']) {
  Object.defineProperty(Land.prototype, name, { configurable: true, writable: true, value(this: Land, ...args: unknown[]) { this.asked.push(`${name} ${args.join()}`); return `${name}:${this === lead}` } })
}
let lead: Land

test('what one land is asked, the other is asked too; what is drawn on it stays its own', () => {
  lead = new Land()
  const beside = new Land()
  const [a, b] = [lead, beside] as unknown as [ReliefController, ReliefController]
  const letGo = together(a, b)
  a.setPlantYear(15)
  assert.equal((a as unknown as { setSun(s: unknown): string }).setSun('noon'), 'setSun:true', 'the answer is the first land’s')
  a.setFeatures([])
  assert.deepEqual(lead.asked, ['setPlantYear 15', 'setSun noon', 'setFeatures '])
  assert.deepEqual(beside.asked, ['setPlantYear 15', 'setSun noon'])

  // The other one changes nothing of the first, and once let go hears no more.
  b.setPlantYear(5)
  assert.equal(lead.asked.length, 3)
  letGo()
  a.setPlantYear(30)
  assert.deepEqual(beside.asked, ['setPlantYear 15', 'setSun noon', 'setPlantYear 5'])
  assert.equal(Object.keys(a).includes('setPlantYear'), false, 'nothing is left on the first land')
})
