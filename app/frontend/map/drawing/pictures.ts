// The library's pictures: each element's own 3D model, taken in the 3D view
// by script/element_pictures.mjs. Addresses only: a picture is downloaded
// when it scrolls into sight.
const PICTURES: Record<string, string> = import.meta.glob('./pictures/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })

export const elementPicture = (kind: string): string | undefined => PICTURES[`./pictures/${kind}.webp`]
