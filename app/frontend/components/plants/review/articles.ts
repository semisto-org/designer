import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { Article, Proof, ReviewSheet } from './types'

type WikiPage = 'wikipedia_en' | 'wikipedia_fr'
// The pages read in this visit; one that did not answer is asked again.
const read = new Map<string, Article>()
const keyOf = (id: number, page: WikiPage) => `${id}/${page}`

/** The article next to the sheet, fetched when its tab first shows; null while it comes. */
export function useArticle(id: number, page: WikiPage): { article: Article | null; retry: () => void } {
  const key = keyOf(id, page)
  const [, redraw] = useState(0)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (read.has(key)) return
    let gone = false
    api<Article>(`/plants/review/${id}/page?page=${page}`)
      .catch((): Article => ({ unavailable: true }))
      .then((article) => { read.set(key, article); if (!gone) redraw((n) => n + 1) })
    return () => { gone = true }
  }, [key, id, page, attempt])
  return { article: read.get(key) ?? null, retry: () => { read.delete(key); setAttempt((n) => n + 1) } }
}

/** The address of a page a value is taken from. */
export function pageUrl(s: ReviewSheet, page: Proof): string | undefined {
  if (page === 'gbif') return s.gbifKey ? `https://www.gbif.org/species/${s.gbifKey}` : undefined
  if (page !== 'wikipedia_en' && page !== 'wikipedia_fr') return undefined
  const article = read.get(keyOf(s.id, page))
  if (article && 'url' in article) return article.url
  const said = s.fields.flatMap((f) => f.evidence).find((e) => e.page === page && e.url)
  return said?.url ?? `https://${page.slice(-2)}.wikipedia.org/wiki/${encodeURIComponent(s.latinName.replace(/ /g, '_'))}`
}
