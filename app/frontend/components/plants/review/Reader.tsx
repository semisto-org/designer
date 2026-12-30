import clsx from 'clsx'
import { ArrowUpRight, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Skeleton } from '@/components/ui/Skeleton'
import { TabButton } from '@/components/ui/TabButton'
import { t } from '@/lib/i18n'
import { useArticle } from './articles'
import { NAME, fieldOf, isMerging, linesOf, pieces } from './model'
import { gbifSays } from './NameRow'
import { latinOf } from './Queue'
import type { GbifName, ReviewSheet } from './types'
import type { Review, Tab } from './useReview'
import { ValueView, fieldLabel } from './values'

const evidenceOf = (s: ReviewSheet) => s.fields.flatMap((f) => f.evidence.map((e) => ({ ...e, field: f.field })))
export const tabsOf = (s: ReviewSheet): Tab[] => ['wikipedia_en', 'wikipedia_fr', 'gbif', ...(evidenceOf(s).some((e) => e.page === 'pfaf') ? ['pfaf' as const] : []), 'more']

/** GBIF's datasets have long titles: the two shortest, and how many more. */
const brief = (sources: string[]) => [...sources].sort((a, b) => a.length - b.length).slice(0, 2).join(', ') + (sources.length > 2 ? ` +${sources.length - 2}` : '')

/** The right column: what the sources say, next to the values, the useful passage underlined. */
export function Reader({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  const tabs = tabsOf(s)
  const tab = tabs.includes(review.tab) ? review.tab : tabs[0]
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (body.current) body.current.scrollTop = 0 }, [s.id, tab])
  return (
    <>
      <div className="flex shrink-0 items-center border-b border-loam-200 pl-2 pr-1 pt-1.5">
        <div role="tablist" aria-label={t('plant_review.reader.label')} className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((x) => <TabButton key={x} role="tab" aria-selected={x === tab} active={x === tab} onClick={() => review.setTab(x)} className="min-h-11 whitespace-nowrap px-2!">{t(`plant_review.reader.${x}`)}</TabButton>)}
        </div>
        <IconButton label={t('plant_review.reader.close')} onClick={() => review.setReaderOpen(false)} className="min-[68.75rem]:hidden!"><X /></IconButton>
      </div>
      <div ref={body} role="tabpanel" tabIndex={0} aria-label={t(`plant_review.reader.${tab}`)} className="relative min-h-0 flex-1 overflow-y-auto px-4 pb-16 pt-4 outline-offset-[-2px] sm:px-5.5">
        {(tab === 'wikipedia_en' || tab === 'wikipedia_fr') ? <Wikipedia key={`${s.id}-${tab}`} sheet={s} page={tab} review={review} />
          : tab === 'gbif' ? <Gbif sheet={s} review={review} /> : tab === 'pfaf' ? <Pfaf sheet={s} review={review} /> : <Elsewhere sheet={s} />}
      </div>
    </>
  )
}

function Wikipedia({ sheet: s, page, review }: { sheet: ReviewSheet; page: 'wikipedia_en' | 'wikipedia_fr'; review: Review }) {
  const { article, retry } = useArticle(s.id, page)
  const text = useRef<HTMLDivElement>(null)
  const line = review.line
  const passages = evidenceOf(s).filter((e) => e.page === page && e.excerpt).map((e) => ({ field: e.field, excerpt: e.excerpt! }))
  const ready = article !== null && 'sections' in article
  const paragraphs = ready ? article.sections.flatMap((x) => x.paragraphs) : []
  const marked = line !== null && line !== NAME && paragraphs.some((p) => pieces(p, passages).some((x) => x.fields.includes(line)))

  // The passage on the current value comes into sight by itself.
  useEffect(() => {
    const mark = text.current?.querySelector<HTMLElement>('mark[data-now]')
    const box = text.current?.closest<HTMLElement>('[role="tabpanel"]')
    if (mark && box) box.scrollTop += mark.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3
  }, [line, ready, s.id, review.readerOpen])

  if (!article) return <div role="status" className="space-y-3"><span className="sr-only">{t('plant_review.reader.loading')}</span><Skeleton className="h-8 w-2/3" />{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
  if ('missing' in article) return <p className="text-loam-500">{t('plant_review.reader.missing')}</p>
  if ('unavailable' in article) return <Unavailable onRetry={retry} />
  const go = (fields: string[]) => {
    const field = fields.find((f) => f === line) ?? fields[0]
    if (linesOf(s, review.target).includes(field)) { review.focus(s.id, field, review.view === 'field' && field !== review.field ? 'sheet' : review.view); review.setTab(page) }
  }
  return (
    <>
      {line && line !== NAME && !isMerging(s) && (
        <p className={clsx('mb-3.5 rounded-xl px-3.5 py-2.5 text-sm', marked ? 'bg-humus-50 text-humus-700' : 'bg-loam-50 text-loam-500')}>
          {t(marked ? 'plant_review.reader.highlighted' : 'plant_review.reader.nothing_on', { field: fieldLabel(line) })}
        </p>
      )}
      <h2 className="text-2xl">{article.title}</h2>
      <p className="mt-1 text-sm text-loam-500"><a href={article.url} target="_blank" rel="noopener noreferrer" className="text-prune-600 underline underline-offset-2">{t('plant_review.reader.open_wikipedia')}</a>, {t('plant_review.reader.license')}</p>
      <div ref={text} lang={article.lang} data-quotable className="mt-1 font-serif text-lg leading-relaxed">
        {article.sections.map((section, i) => (
          <section key={i}>
            {section.heading && <h3 className="mb-1.5 mt-5 text-xl font-medium">{section.heading}</h3>}
            {section.paragraphs.map((p, j) => (
              <p key={j} className="mt-2.5">
                {pieces(p, passages).map((x, k) => x.fields.length === 0 ? x.text : (
                  <mark key={k} role="button" tabIndex={-1} data-now={line && x.fields.includes(line) ? '' : undefined} title={x.fields.map(fieldLabel).join(', ')}
                    onClick={() => { if (!window.getSelection()?.toString()) go(x.fields) }}
                    className={clsx('cursor-pointer text-inherit', line && x.fields.includes(line) ? 'rounded-t-sm border-b-[3px] border-humus-300 bg-humus-100' : 'border-b-2 border-prune-200 bg-transparent')}>
                    {x.text}
                  </mark>
                ))}
              </p>
            ))}
          </section>
        ))}
      </div>
      <Cite review={review} />
    </>
  )
}

/** The words selected, those cut at either end taken whole. */
function wholeWords(range: Range): string {
  const r = range.cloneRange()
  const text = (node: Node) => (node.nodeType === Node.TEXT_NODE ? node.textContent ?? '' : '')
  if (r.collapsed) return ''
  const [head, tail] = [text(r.startContainer), text(r.endContainer)]
  let [from, to] = [r.startOffset, r.endOffset]
  while (from > 0 && from < head.length && /[\p{L}\p{N}]/u.test(head[from]) && /[\p{L}\p{N}]/u.test(head[from - 1])) from--
  while (to > 0 && to < tail.length && /[\p{L}\p{N}]/u.test(tail[to - 1]) && /[\p{L}\p{N}]/u.test(tail[to])) to++
  if (head) r.setStart(r.startContainer, from)
  if (tail) r.setEnd(r.endContainer, to)
  return r.toString().replace(/\s+/g, ' ').trim()
}

/** Selecting a passage offers to quote it for the value in hand. */
function Cite({ review }: { review: Review }) {
  const [at, setAt] = useState<{ text: string; top: number; left: number } | null>(null)
  const { line, locked, sheet } = review
  const can = !!line && line !== NAME && !locked && !!sheet && !isMerging(sheet) && !!fieldOf(sheet, line)
  useEffect(() => {
    const look = () => {
      const picked = document.getSelection()
      const text = picked?.rangeCount ? wholeWords(picked.getRangeAt(0)) : ''
      const inside = picked?.anchorNode?.parentElement?.closest('[data-quotable]')
      if (!can || !picked || !inside || text.length < 3 || text.length > 400) return setAt(null)
      const box = picked.getRangeAt(0).getBoundingClientRect()
      setAt({ text, top: Math.min(window.innerHeight - 60, box.bottom + 8), left: Math.max(10, Math.min(window.innerWidth - 270, box.left)) })
    }
    document.addEventListener('selectionchange', look)
    return () => document.removeEventListener('selectionchange', look)
  }, [can])
  if (!at || !line) return null
  return (
    <Button className="fixed z-30 min-h-11 shadow-xl" style={{ top: at.top, left: at.left }} onPointerDown={(e) => e.preventDefault()}
      onClick={() => { document.getSelection()?.removeAllRanges(); setAt(null); review.edit(at.text) }}>
      {t('plant_review.reader.cite', { field: fieldLabel(line) })}
    </Button>
  )
}

function Unavailable({ onRetry }: { onRetry: () => void }) {
  return <div className="text-loam-500"><p>{t('plant_review.reader.unavailable')}</p><Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>{t('plant_review.reader.retry')}</Button></div>
}

function Facts({ rows }: { rows: { label: string; value: ReactNode; on?: boolean }[] }) {
  return (
    <dl className="mt-3.5 border-t border-loam-100">
      {rows.map((r, i) => <div key={i} className={clsx('flex items-center gap-3 border-b border-loam-100 py-2.5', r.on && 'bg-humus-50')}><dt className="w-2/5 shrink-0 text-loam-500">{r.label}</dt><dd className="min-w-0 flex-1">{r.value}</dd></div>)}
    </dl>
  )
}

function Out({ href, title, note }: { href: string; title: string; note?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="flex min-h-13 items-center justify-between gap-2.5 border-b border-loam-100 py-1.5 text-prune-600 hover:underline">
      <span>{title}{note && <span className="block text-sm text-loam-500">{note}</span>}</span><ArrowUpRight className="h-5 w-5 shrink-0" aria-hidden />
    </a>
  )
}

function Gbif({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  const names = review.names[s.id]
  const key = s.naming?.key ?? s.gbifKey
  const link = <div className="mt-3"><Out href={key ? `https://www.gbif.org/species/${key}` : `https://www.gbif.org/species/search?q=${encodeURIComponent(s.latinName)}`} title={t('plant_review.reader.open_gbif')} note={t('plant_review.reader.gbif_note')} /></div>
  if (names === 'unavailable') return <><Unavailable onRetry={() => review.askGbif(s.id)} />{link}</>
  const label = (n: GbifName) => t(n.language === 'nl' ? 'plant_review.reader.dutch' : 'plant_review.reader.french')
  return (
    <>
      <h2 className="text-2xl">{s.latinName}</h2>
      {s.naming && <p className="mt-2.5">{gbifSays(s.naming)}</p>}
      {!names && !review.locked ? <Skeleton className="mt-4 h-24 w-full" /> : (
        <Facts rows={[
          ...(s.family ? [{ label: t('plant_review.reader.family'), value: s.family }] : []),
          ...(names ?? []).map((n) => ({ label: label(n), value: <><b className="font-semibold">{n.name}</b><span className="block text-sm text-loam-500">{brief(n.sources)}</span></> })),
        ]} />
      )}
      {names?.length === 0 && <p className="mt-3 text-loam-500">{t('plant_review.reader.no_names')}</p>}
      {link}
    </>
  )
}

function Pfaf({ sheet: s, review }: { sheet: ReviewSheet; review: Review }) {
  const said = evidenceOf(s).filter((e) => e.page === 'pfaf')
  const url = said.find((e) => e.url)?.url ?? `https://pfaf.org/user/Plant.aspx?LatinName=${encodeURIComponent(s.latinName)}`
  return (
    <>
      <h2 className="text-2xl">Plants For A Future</h2>
      <p className="mt-2.5 text-loam-500">{t('plant_review.reader.pfaf_note')}</p>
      <Facts rows={said.map((e) => ({ label: fieldLabel(e.field), value: <ValueView field={e.field} value={e.value} specs={review.specs} />, on: e.field === review.line }))} />
      <div className="mt-3"><Out href={url} title={t('plant_review.reader.open_pfaf')} /></div>
    </>
  )
}

function Elsewhere({ sheet: s }: { sheet: ReviewSheet }) {
  const q = encodeURIComponent(latinOf(s))
  return (
    <>
      <h2 className="text-2xl">{t('plant_review.reader.more_title')}</h2>
      <p className="mb-1.5 mt-2.5 text-loam-500">{t('plant_review.reader.more_intro')}</p>
      <Out href={`https://powo.science.kew.org/results?q=${q}`} title="Plants of the World Online" note={t('plant_review.reader.powo')} />
      <Out href={`https://www.inaturalist.org/taxa/search?q=${q}`} title="iNaturalist" note={t('plant_review.reader.inaturalist')} />
      <Out href={`https://commons.wikimedia.org/w/index.php?search=${q}`} title="Wikimedia Commons" note={t('plant_review.reader.commons')} />
      <Out href={`https://scholar.google.com/scholar?q=${q}`} title="Google Scholar" note={t('plant_review.reader.scholar')} />
    </>
  )
}
