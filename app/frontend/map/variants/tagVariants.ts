import type { TagCount } from '../tags/tags.ts'

/**
 * The key a variant's name and a tag are compared on: case and edge spaces
 * do not count, accents do (« Jardin-forêt » is not « Jardin-foret »).
 * Twin of MapVariant.name_key on the server.
 */
export const nameKey = (value: string) => value.normalize('NFC').trim().toLowerCase()

export type TagChoice = TagCount & {
  /** The variant already named like the tag: the tag fills it instead of making a second one. */
  variant: { id: number; name: string } | null
}

/**
 * Every tag of the common planned elements, each with the variant that
 * already carries its name, if any. A tag named like a variant is never
 * hidden: the person often makes an empty « Jardin-forêt » first, then
 * tags its elements « Jardin-forêt » to gather them there.
 */
export function tagChoices(tags: TagCount[], variants: { id: number; name: string }[]): TagChoice[] {
  return tags.map((entry) => {
    const variant = variants.find((v) => nameKey(v.name) === nameKey(entry.tag))
    return { ...entry, variant: variant ? { id: variant.id, name: variant.name } : null }
  })
}
