// How a spot suits a plant, as the hand on the land says it: « Bon endroit »
// is a promise, so it takes both its light and its soil to be known and
// right. A plant whose sheet does not name the full sun is not told it is at
// its best there. Pure, tested in test/frontend/relief.

import type { FitNote, PlantFit, PlantNeeds } from '../plantFit.ts'

const LIGHT = new Set(['sun', 'shade_ok', 'sun_for_shade', 'shade_for_sun'])
const SOIL = new Set(['soil_match', 'soil_wetter', 'soil_drier', 'ditch_ok'])

export function trulySuits(needs: PlantNeeds, fit: PlantFit): PlantFit {
  if (fit.level !== 'good') return fit
  // Wild garlic takes half shade or shade: noon in June burns it.
  if (fit.notes.some(({ key }) => key === 'sun') && !needs.exposures.includes('sun')) {
    const notes = fit.notes.map((note): FitNote => (note.key === 'sun' ? { key: 'sun_for_shade', tone: 'warn' } : note))
    return { level: 'fair', notes, checks: [...new Set([...fit.checks, 'june_noon' as const])] }
  }
  const knows = (keys: ReadonlySet<string>) => fit.notes.some(({ key }) => keys.has(key))
  const atHome = fit.notes.some(({ key }) => key === 'in_water')
  return knows(LIGHT) && (atHome || knows(SOIL)) ? fit : { ...fit, level: 'unknown' }
}
