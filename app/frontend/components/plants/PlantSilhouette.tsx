import { useId } from 'react'
import { formatDecimal } from '@/components/plants/format'
import { PLATE_COLORS, PLATE_INK } from '@/components/plants/specimen'
import { PERSON_M, personPath, silhouette, type SilhouetteInput } from '@/components/plants/silhouette'
import { t } from '@/lib/i18n'

/**
 * « À taille adulte »: the grown plant in ink and watercolour beside a person
 * of 1.75 m, its roots drawn under the ground line after their type. Says
 * nothing when the catalogue does not know its height.
 */
export function PlantSilhouette({ plant, className = '' }: { plant: SilhouetteInput; className?: string }) {
  const id = useId().replace(/:/g, '')
  const drawing = silhouette(plant)
  if (!drawing) return null
  const { box, roots } = drawing
  const tall = box.top - box.bottom
  const color = PLATE_COLORS[plant.strata] ?? PLATE_COLORS.shrub
  const rootKnown = roots.shape !== 'unknown'

  return (
    <figure className={className}>
      <svg
        viewBox={`${box.left} ${-box.top} ${box.right - box.left} ${tall}`}
        className="max-h-80 w-full"
        role="img"
        aria-label={t('plants.silhouette.alt', { height: formatDecimal(drawing.height), spread: formatDecimal(drawing.spread) })}
      >
        <defs>
          <filter id={`wash-${id}`} primitiveUnits="userSpaceOnUse" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency={1 / (tall * 0.06)} numOctaves={2} seed={4} />
            <feDisplacementMap in="SourceGraphic" scale={tall * 0.025} />
          </filter>
        </defs>
        <g transform="scale(1 -1)">
          {/* Soil: a light band under the ground line. */}
          <rect x={box.left} y={box.bottom} width={box.right - box.left} height={-box.bottom} className="fill-loam-100" />
          <g filter={`url(#wash-${id})`} style={{ mixBlendMode: 'multiply' }}>
            {drawing.wash.map((d, i) => <path key={i} d={d} fill={color} fillOpacity={0.55} stroke={color} strokeOpacity={0.6} strokeWidth={tall * 0.004} />)}
          </g>
          <g fill="none" stroke={PLATE_INK} strokeLinecap="round" vectorEffect="non-scaling-stroke">
            {drawing.ink.map((d, i) => <path key={i} d={d} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />)}
            {roots.lines.map((d, i) => (
              <path key={`r${i}`} d={d} strokeWidth={1.1} strokeDasharray={rootKnown ? undefined : '3 3'} vectorEffect="non-scaling-stroke" />
            ))}
            <line x1={box.left} y1={0} x2={box.right} y2={0} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
          </g>
          <path d={personPath(drawing.personX)} fill={PLATE_INK} />
        </g>
      </svg>
      <figcaption className="mt-1 text-sm text-loam-600">
        {t('plants.silhouette.caption', { height: formatDecimal(drawing.height), spread: formatDecimal(drawing.spread), person: formatDecimal(PERSON_M) })}{' '}
        {rootKnown
          ? t('plants.silhouette.roots', { type: t(`plants.silhouette.root_types.${roots.shape}`) })
          : t('plants.silhouette.roots_unknown')}
      </figcaption>
    </figure>
  )
}
