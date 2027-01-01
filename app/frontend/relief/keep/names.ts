// How a step of the history calls what it changed: its own name, its species,
// else what it is.

import { t } from '@/lib/i18n'
import type { IdeaStep } from '@/map/editor/ideaSteps'
import type { MapFeature } from '@/types'
import { compositionsOf, isComposed } from './compositions.ts'
import { inputsOf } from './inputs.ts'

export function elementName(mapId: number, feature: MapFeature | undefined, grown?: { name: string | null } | null): string {
  if (!feature) return t('relief_repair.something')
  const { name, kind, species_id: species, variety_id: variety } = feature.properties
  return name?.trim() || grown?.name || (species ? inputsOf(mapId, Number(species), variety ? Number(variety) : null)?.name : null) || (kind === 'patch' ? grownName(mapId, feature) : null) || t(`editor.kinds.${kind}`)
}

/** A patch nobody named is what grows in it: « Ail des ours », « Ail des ours et 2 autres ». */
function grownName(mapId: number, feature: MapFeature): string | null {
  const [first, ...others] = (isComposed(feature.properties.kind) && compositionsOf(mapId).in(feature)) || []
  const name = first && inputsOf(mapId, first.species_id, first.variety_id)?.name
  if (!name) return null
  return others.length ? t('relief_guild.compose.and_others', { name, count: others.length }) : t('relief_guild.compose.alone', { name })
}

/**
 * One's own version kept beside someone else's: « La mare (version de Camille) »,
 * whoever reads the map. `taken`: the names already there.
 */
export function copyName(name: string, who: string | null, taken: ReadonlySet<string>): string {
  const called = (count: number | null) => t(who ? 'relief_repair.copy.of' : 'relief_repair.copy.other', { name, who: who ?? '', again: count ? ` ${count}` : '' })
  let count = 1
  let own = called(null)
  while (taken.has(own)) own = called(++count)
  return own
}

/** What was done to an idea itself: « le choix de « Le verger en haut » ». */
export const ideaStepSaid = (step: IdeaStep, nameOf: (id: number) => string) => t(`relief_ideas.step.${step.is}`, { name: step.is === 'named' ? step.name : nameOf(step.id) })

/** « l'ajout de… »: a line of the list starts with a capital. */
export const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)

/** « A name » never leaves one of its marks alone on a line. */
export const quoted = (text: string) => text.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»')
