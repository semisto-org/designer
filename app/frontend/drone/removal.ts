/**
 * Removing a drone view the server answers « not found » for: the list on
 * screen was older than the map, the view having been removed in the
 * meantime (another tab, another editor, a tab put to sleep by the browser
 * and woken up). What the person asked for is already done.
 */
export function alreadyGone(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { status?: unknown }).status === 404
}
