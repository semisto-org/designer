/**
 * Which interface the map editor wears, and at which level. Pure rules
 * (no React, no storage), tested in test/frontend/studio.
 *
 * - `classic`: the rail, the header and the panels;
 * - `studio`: the land alone on the page, a crate of things to put on it, a
 *   sun, a cloud and a stem of years (map/studio/Studio).
 *
 * The studio has two levels: `simple` (what everyone needs) and `workshop`
 * (« Atelier »: the same screen plus every tool and every sheet).
 */
export type EditorInterface = 'classic' | 'studio'
export type StudioLevel = 'simple' | 'workshop'

/** The narrowest screen the studio is made for (an iPad held upright); a phone keeps its own bar and drawer. */
export const STUDIO_QUERY = '(min-width: 768px)'

/** `?interface=studio` or `?interface=classic`, else what this browser remembers, else the studio for Semisto's admins while it is tried out. */
export function chosenInterface(asked: string | null, stored: string | null, admin: boolean): EditorInterface {
  const known = (value: string | null): value is EditorInterface => value === 'classic' || value === 'studio'
  if (known(asked)) return asked
  if (known(stored)) return stored
  return admin ? 'studio' : 'classic'
}

/** Simple first; a professional's map (its design steps hidden) opens on the workshop until one chooses. */
export function chosenLevel(stored: string | null, professional: boolean): StudioLevel {
  if (stored === 'simple' || stored === 'workshop') return stored
  return professional ? 'workshop' : 'simple'
}

export type HandsLayout = 'row' | 'stacked' | 'tight'

/**
 * How the foot of the page is laid out in `width` px: everything on one
 * line, or the crate above the rest (a tablet held upright), or a crate of
 * small pictures when the page is too low for the large ones.
 */
export function handsLayout(width: number, height: number): HandsLayout {
  if (width >= 1140) return 'row'
  return height < 700 ? 'tight' : 'stacked'
}

/** Room kept around the parcel when it is framed: the sky above, the hands below, the stem on the right. */
export function framing(width: number, height: number) {
  const upright = width < 1140
  const share = (px: number, of: number, most: number) => Math.round(Math.min(px, of * most))
  return { top: share(upright ? 250 : 165, height, 0.25), bottom: share(upright ? 270 : 185, height, 0.26), left: share(80, width, 0.08), right: share(170, width, 0.17) }
}
