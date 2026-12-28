import { elementFor } from '@/map/drawing/catalog'

const RECENT_KEY = 'designer:drawing:recent'
const RECENT_MAX = 6

/** The elements drawn lately from this browser, the last one first. */
export function loadRecent(): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((k) => typeof k === 'string' && elementFor(k)) : []
  } catch {
    return []
  }
}

export function rememberRecent(kind: string) {
  const next = [kind, ...loadRecent().filter((k) => k !== kind)].slice(0, RECENT_MAX)
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // Storage unavailable: no recent list, nothing else changes.
  }
}
