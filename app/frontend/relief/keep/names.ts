// How a step of the history calls what it changed: its own name, its species,
// else what it is.

import { t } from '@/lib/i18n'
import type { MapFeature } from '@/types'
import { inputsOf } from './inputs.ts'

export function elementName(mapId: number, feature: MapFeature | undefined, grown?: { name: string | null } | null): string {
  if (!feature) return t('relief_repair.something')
  const { name, kind, species_id: species, variety_id: variety } = feature.properties
  return name?.trim() || grown?.name || (species ? inputsOf(mapId, Number(species), variety ? Number(variety) : null)?.name : null) || t(`editor.kinds.${kind}`)
}

/** « l'ajout de… »: a line of the list starts with a capital. */
export const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1)

/** « A name » never leaves one of its marks alone on a line. */
export const quoted = (text: string) => text.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»')
