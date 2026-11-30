import { Link } from '@inertiajs/react'
import clsx from 'clsx'
import { ArrowLeft, Printer } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
import { formatNumber, t } from '@/lib/i18n'
import { FAMILY_COLORS, scaleBar, type WorksImage } from '@/territories/works'
import type { Work, WorkFamily, WorkStatus } from '@/types/territories'

export const w = (key: string, options?: Record<string, string | number>) => t(`territories.works.${key}`, options)

/** 1 mm in CSS pixels (96 dpi). */
export const MM = 96 / 25.4

/**
 * A sheet at its real paper size (`widthMm` × `heightMm`), shown scaled to
 * the screen's width and printed at 100 %, one sheet per page.
 */
export function Paper({ widthMm, heightMm, children, className }: { widthMm: number; heightMm: number; children: ReactNode; className?: string }) {
  const outer = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.5)
  useEffect(() => {
    const node = outer.current
    if (!node) return
    const update = () => setScale(Math.min(1, node.clientWidth / (widthMm * MM)))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [widthMm])
  return (
    <div ref={outer} className="works-paper-frame w-full" style={{ height: heightMm * MM * scale }}>
      <div
        className={clsx('works-paper relative origin-top-left overflow-hidden bg-white text-loam-900 shadow-xl', className)}
        style={{ width: `${widthMm}mm`, height: `${heightMm}mm`, transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  )
}

/** The paper size (each page prints one size), and nothing but the sheets on paper. */
export function PrintStyles({ size }: { size: string }) {
  return (
    <style>{`
@page { size: ${size}; margin: 0; }
@media print {
  html, body { background: white !important; }
  .works-paper-frame { height: auto !important; }
  .works-paper { transform: none !important; box-shadow: none !important; break-after: page; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .works-paper:last-child { break-after: auto; }
}
`}</style>
  )
}

/** A work's number, in the colour of its family; dashed for « à vérifier », hazy for a fuzzy zone. */
export function WorkBadge({ work, sizeMm, className, style }: { work: Pick<Work, 'number' | 'family' | 'status'>; sizeMm: number; className?: string; style?: CSSProperties }) {
  return (
    <span
      className={clsx('inline-flex shrink-0 items-center justify-center rounded-full font-sans font-bold leading-none text-white', className)}
      style={{
        width: `${sizeMm}mm`, height: `${sizeMm}mm`, fontSize: `${sizeMm * 0.52}mm`,
        background: FAMILY_COLORS[work.family],
        border: `${sizeMm * 0.09}mm ${work.status === 'to_check' ? 'dashed' : 'solid'} white`,
        boxShadow: work.status === 'fuzzy' ? `0 0 ${sizeMm * 0.5}mm ${FAMILY_COLORS[work.family]}` : '0 0.3mm 0.8mm rgba(0,0,0,0.35)',
        ...style,
      }}
    >
      {work.number}
    </span>
  )
}

/** The map image with each work's number pinned where it lies, a scale bar and the north. */
export function WorksMap({ image, works, badgeMm, highlight, className, children }: {
  image: WorksImage; works: Work[]; badgeMm: number; highlight?: number; className?: string; children?: ReactNode
}) {
  const bar = scaleBar(image)
  return (
    <div className={clsx('relative overflow-hidden', className)}>
      <img src={image.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
      {works.map((work) => {
        const at = image.positions[work.id]
        if (!at) return null
        const on = highlight == null || highlight === work.id
        return (
          <WorkBadge key={work.id} work={work} sizeMm={on ? badgeMm : badgeMm * 0.7}
            className={clsx('absolute -translate-x-1/2 -translate-y-1/2', !on && 'opacity-60')}
            style={{ left: `${at[0]}%`, top: `${at[1]}%` }} />
        )
      })}
      <div className="absolute bottom-[3mm] left-[3mm] rounded-[1.5mm] bg-white/90 px-[2.5mm] py-[1.5mm]" style={{ width: `calc(${bar.percent}% + 5mm)` }}>
        <div className="h-[1.2mm] border-x-[0.4mm] border-b-[0.4mm] border-loam-900" />
        <p className="mt-[0.8mm] font-sans text-[3.2mm] leading-none text-loam-900">{bar.meters >= 1000 ? `${formatNumber(bar.meters / 1000)} km` : `${bar.meters} m`}</p>
      </div>
      <div className="absolute right-[3mm] top-[3mm] flex flex-col items-center rounded-full bg-white/90 px-[2mm] py-[1.5mm] font-sans font-bold text-loam-900" aria-hidden>
        <span className="text-[4mm] leading-none">▲</span>
        <span className="text-[3.6mm] leading-none">{w('north')}</span>
      </div>
      {children}
    </div>
  )
}

const FAMILIES: WorkFamily[] = ['tree', 'water', 'soil', 'other']
const STATUSES: WorkStatus[] = ['verified', 'to_check', 'fuzzy']

/** What the colours and lines of the plan mean. */
export function WorksLegend({ works, version, className }: { works: Work[]; version: 'working' | 'public'; className?: string }) {
  const families = FAMILIES.filter((family) => works.some((work) => work.family === family))
  const statuses = STATUSES.filter((status) => works.some((work) => work.status === status) && (version === 'working' || status !== 'fuzzy'))
  return (
    <div className={clsx('grid gap-[2mm]', className)}>
      {families.map((family) => (
        <p key={family} className="flex items-center gap-[2.5mm]">
          <span className="block h-[2.4mm] w-[10mm] shrink-0 rounded-full" style={{ background: FAMILY_COLORS[family] }} aria-hidden />
          {w(`family.${family}`)}
        </p>
      ))}
      {statuses.map((status) => (
        <p key={status} className="flex items-center gap-[2.5mm]">
          <span className="flex w-[10mm] shrink-0 items-center" aria-hidden>
            {status === 'verified' && <span className="block h-[1.4mm] w-full rounded-full bg-loam-800" />}
            {status === 'to_check' && <span className="block w-full border-t-[1.4mm] border-dashed border-loam-800" />}
            {status === 'fuzzy' && <span className="block h-[3mm] w-full rounded-full bg-loam-500/60 blur-[0.8mm]" />}
          </span>
          {w(`status.${status}`)}
        </p>
      ))}
      <p className="flex items-center gap-[2.5mm]">
        <span className="block h-[1.4mm] w-[10mm] shrink-0 rounded-full bg-prune-900 ring-[0.5mm] ring-white" aria-hidden />
        {t('territories.legend.commune')}
      </p>
      <p className="flex items-center gap-[2.5mm]">
        <span className="block h-[4mm] w-[10mm] shrink-0 rounded-[0.8mm] border-[0.5mm] border-clay-500 bg-clay-500/35" aria-hidden />
        {t('territories.legend.priority_high')}
      </p>
    </div>
  )
}

/** « 1 250 m », « 2,4 ha »: what a quantity reads like on paper. */
export const meters = (m: number) => (m >= 10_000 ? `${formatNumber(Math.round(m / 100) / 10)} km` : `${formatNumber(Math.round(m))} m`)
export const surface = (m2: number) => (m2 >= 10_000 ? `${formatNumber(Math.round(m2 / 1000) / 10)} ha` : `${formatNumber(Math.round(m2))} m²`)

/** The quantities of a work on one line: « 640 m · 210 arbres · 1 200 arbustes ». */
export function quantityLine(work: Work): string {
  const q = work.quantities
  const parts: string[] = []
  if (q.lengthM) parts.push(meters(q.lengthM))
  if (q.areaM2) parts.push(surface(q.areaM2))
  if (q.trees) parts.push(w('total_trees', { count: formatNumber(q.trees) }))
  if (q.shrubs) parts.push(w('total_shrubs', { count: formatNumber(q.shrubs) }))
  if (q.volumeM3) parts.push(`${formatNumber(q.volumeM3)} m³`)
  if (parts.length === 0 && work.magnitude) parts.push(work.magnitude)
  return parts.join(' · ')
}

/** A centred « preparing » note while the maps are drawn. */
export function Preparing({ text }: { text: string }) {
  return <div className="absolute inset-0 grid place-items-center bg-loam-100 font-sans text-[6mm] text-loam-600">{text}</div>
}

/** Back, version, plan or sheets, print: on screen only. */
export function Toolbar({ territoryId, working, here, tip, printLabel, extra }: {
  territoryId: number; working: boolean; here: 'plan' | 'sheets'; tip: string; printLabel: string; extra?: ReactNode
}) {
  const base = `/territories/${territoryId}/works${here === 'sheets' ? '/sheets' : ''}`
  return (
    <div className="sticky top-0 z-20 border-b border-loam-200 bg-white/95 px-4 py-3 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
        <Link href={`/territories/${territoryId}`} className="mr-auto inline-flex items-center gap-1 text-base font-medium text-prune-700 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />{w('back')}
        </Link>
        <ButtonLink href={here === 'plan' ? `/territories/${territoryId}/works/sheets${working ? '' : '?version=public'}` : `/territories/${territoryId}/works${working ? '' : '?version=public'}`} size="sm" variant="secondary">
          {here === 'plan' ? w('open_sheets') : w('open_plan')}
        </ButtonLink>
        <ButtonLink href={`${base}${working ? '?version=public' : ''}`} size="sm" variant="secondary">{working ? w('switch_public') : w('switch_working')}</ButtonLink>
        {extra}
        <Button size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden />{printLabel}</Button>
      </div>
      <p className="mx-auto mt-1 max-w-6xl text-base text-loam-500">{tip}</p>
    </div>
  )
}
