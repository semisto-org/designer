/**
 * A document heavier than this travels in parts (Maps::DocumentUploadsController):
 * Cloudflare, in front of the app, refuses any request over 100 MB, and one
 * long request from a modest connection is cut by the proxies well before.
 */
export const PARTS_ABOVE = 8 * 1024 * 1024

/**
 * Where to announce `size` bytes sent to a documents `endpoint` in parts,
 * or null when the file goes in one request: a light file, or an endpoint
 * other than a map's library (the project sheet's private link).
 */
export function partsEndpoint(endpoint: string, size: number): string | null {
  if (size <= PARTS_ABOVE) return null
  const match = /^\/maps\/(\d+)\/documents$/.exec(endpoint)
  return match ? `/maps/${match[1]}/document_uploads` : null
}
