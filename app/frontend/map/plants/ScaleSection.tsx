import { useState } from 'react'
import { X } from 'lucide-react'
import { formatDecimal } from '@/components/plants/format'
import { personPath } from '@/components/plants/silhouette'
import { PLATE_COLORS, PLATE_INK } from '@/components/plants/specimen'
import { Button } from '@/components/ui/Button'
import { HandNote } from '@/components/ui/HandNote'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { scaleSection } from '@/map/plants/sectionToScale'
import type { GrowingPlant } from '@/map/time/growth'

const FOLDED = 'terranova:scale-section:folded'

function readFolded(): boolean {
  try { return window.localStorage.getItem(FOLDED) === '1' } catch { return false }
}

/** Metres to the decimetre, whole from 10 m up. */
const metres = (value: number) => formatDecimal(value >= 10 ? Math.round(value) : Number(value.toFixed(1)))

/**
 * While a tree is being placed: the tree 5, 15 and 30 years on beside a
 * person, at one scale, and how many steps wide its crown will be outdoors.
 */
export function ScaleSection({ plant, name }: { plant: GrowingPlant; name: string }) {
  const [folded, setFolded] = useState(readFolded)
  const section = scaleSection(plant)
  if (!section) return null
  const fold = (value: boolean) => {
    setFolded(value)
    try { window.localStorage.setItem(FOLDED, value ? '1' : '0') } catch { /* Kept for this visit only. */ }
  }
  const last = section.trees[section.trees.length - 1]
  const summary = t('palette.scale.summary', { years: last.year, height: formatDecimal(Math.round(last.height)), spread: formatDecimal(Math.round(last.spread)) })
  const card = 'pointer-events-auto rounded-2xl border border-loam-200 bg-white/95 text-sm text-loam-700 shadow-lg backdrop-blur'
  if (folded) {
    return (
      <Button size="sm" variant="secondary" onClick={() => fold(false)} className="pointer-events-auto shadow-lg">{summary}</Button>
    )
  }
  const color = PLATE_COLORS[plant.strata] ?? PLATE_COLORS.shrub
  return (
    <figure className={`${card} relative w-[min(19rem,calc(100vw-1.5rem))] p-3`} aria-label={t('palette.scale.alt', { name })}>
      <IconButton label={t('palette.scale.fold')} onClick={() => fold(true)} className="absolute right-1 top-1"><X /></IconButton>
      <div className="relative mr-6">
        <svg viewBox={`0 ${-section.height} ${section.width} ${section.height * 1.01}`} className="mx-auto block max-h-24 w-full md:max-h-32" role="img" aria-label={summary}>
          <g transform="scale(1 -1)">
            {section.trees.map((tree) => (
              <g key={tree.year} transform={`translate(${tree.x} 0)`}>
                {tree.wash.map((d, i) => <path key={i} d={d} fill={color} fillOpacity={0.5} stroke={color} strokeOpacity={0.6} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                {tree.ink.map((d, i) => <path key={i} d={d} fill="none" stroke={PLATE_INK} strokeWidth={1.4} strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
              </g>
            ))}
            <path d={personPath(section.personX)} fill={PLATE_INK} />
            <line x1={0} y1={0} x2={section.width} y2={0} stroke={PLATE_INK} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
      </div>
      <figcaption>
        <ul className="mt-1.5 grid grid-cols-3 gap-2 text-center tabular-nums">
          {section.trees.map((tree) => (
            <li key={tree.year}>
              <span className="block font-medium text-loam-900">{t('palette.scale.year', { year: tree.year })}</span>
              {t('palette.scale.size', { height: metres(tree.height), spread: metres(tree.spread) })}
            </li>
          ))}
        </ul>
        <HandNote tone="leaf" className="mt-1.5">{t('palette.scale.steps', { steps: section.steps })}</HandNote>
      </figcaption>
    </figure>
  )
}
