import clsx from 'clsx'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { NumberPin } from '@/components/ui/NumberPin'
import { Segmented } from '@/components/ui/Segmented'
import { localeTag, t } from '@/lib/i18n'
import { crownColour, frameOf, hoursKey, noonShadow, pathOf, scaleBar, spreadMarks, WASH, type LngLat, type Moment, type NumberedRemark, type Plan, type ShapeGroup } from './model'

/** From the ground up: what is painted first lies under the rest. */
const GROUND: ShapeGroup[] = ['wood', 'water', 'bed', 'path', 'hedge', 'building']
const LINES: Partial<Record<ShapeGroup, number>> = { path: 1.4, hedge: 1.6, wall: 0.4, water: 1.5 }
const PIN_PX = 30

const momentLabel = (moment: Moment) => (moment === 'today' ? t('diagnosis.plan.today') : t('diagnosis.plan.year', { year: moment }))

/**
 * The garden as painted in the notebook, north up and to scale, with the
 * numbers of the remarks and the years one can turn: crowns open and their
 * noon shadow stretches over the beds. A picture to understand the remarks;
 * the map stays the place where one draws.
 */
export function PaintedPlan({ plan, name, remarks, moment, onMoment, selected, onSelect }: {
  plan: Plan
  name: string
  remarks: NumberedRemark[]
  moment: Moment
  onMoment: (moment: Moment) => void
  selected: string | null
  onSelect: (key: string) => void
}) {
  const sheet = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  useLayoutEffect(() => {
    if (!sheet.current) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(sheet.current)
    return () => observer.disconnect()
  }, [])

  const frame = useMemo(() => frameOf(plan), [plan])
  const marks = useMemo(() => {
    const placed = frame ? remarks.filter((r) => r.point) : []
    const spots = frame ? spreadMarks(placed.map((r) => frame.place(r.point as LngLat)), (PIN_PX * frame.width) / Math.max(width, 200), frame) : []
    return placed.map((remark, i) => ({ remark, spot: spots[i] }))
  }, [frame, remarks, width])
  const ground = useMemo(() => frame && GROUND.flatMap((group) => plan.shapes.filter((s) => s.group === group)).map((shape) => {
    const line = shape.geometry.type.endsWith('LineString')
    const stroke = line ? (LINES[shape.group] ?? 1) * frame.metre : 1.5
    return (
      <path key={shape.id} d={pathOf(shape.geometry, frame)} fill={line ? 'none' : WASH[shape.group]} stroke={WASH[shape.group]}
        strokeWidth={Math.max(stroke, 1.5)} strokeLinecap="round" strokeLinejoin="round" fillOpacity={0.8} />
    )
  }), [frame, plan])
  if (!frame) return null

  const index = plan.moments.indexOf(moment)
  const plants = plan.plants.map((plant) => ({ plant, at: frame.place([plant.lng, plant.lat]), size: plant.sizes[index] })).filter((p) => p.size)
  const outline = pathOf(plan.boundary, frame)
  const bar = scaleBar(frame)
  const beds = plan.beds.filter((bed) => bed.hours[hoursKey(moment)] !== undefined)

  return (
    <figure className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-loam-900/10">
      <div ref={sheet} className="relative">
        <svg viewBox={`0 0 ${frame.width} ${frame.height}`} className="block w-full bg-loam-50" role="img" aria-label={t('diagnosis.plan.label')}>
          <defs>
            <filter id="diagnosis-wash" x="-5%" y="-5%" width="110%" height="110%">
              <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="3" seed="7" result="grain" />
              <feDisplacementMap in="SourceGraphic" in2="grain" scale="7" />
            </filter>
            <radialGradient id="diagnosis-ground" cx="40%" cy="35%" r="80%">
              <stop offset="0" stopColor={WASH.ground} />
              <stop offset="1" stopColor={WASH.ground2} />
            </radialGradient>
            <filter id="diagnosis-shade" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="5" /></filter>
            {outline && <clipPath id="diagnosis-land"><path d={outline} /></clipPath>}
          </defs>
          {outline && (
            <g filter="url(#diagnosis-wash)">
              <path d={outline} fill="url(#diagnosis-ground)" />
              <path d={outline} fill="none" stroke={WASH.hedge} strokeWidth="3" strokeOpacity="0.55" />
            </g>
          )}
          <g filter="url(#diagnosis-wash)">{ground}</g>
          <g opacity="0.3" fill={WASH.shadow} filter="url(#diagnosis-shade)" clipPath={outline ? 'url(#diagnosis-land)' : undefined}>
            {plants.map(({ plant, at, size }) => {
              // The crown hangs above its trunk: its shadow is an oval laid towards the pole.
              const radius = (size![1] / 2) * frame.metre
              const long = noonShadow(size![0], plant.lat) * frame.metre
              return (
                <ellipse key={plant.id} cx={at[0]} cy={at[1] - Math.sign(plant.lat || 1) * long * 0.55} rx={radius * 0.95} ry={long * 0.45 + radius * 0.5}
                  className="transition-all duration-700 motion-reduce:transition-none" />
              )
            })}
          </g>
          {plants.map(({ plant, at, size }) => {
            const radius = Math.max((size![1] / 2) * frame.metre, 2.5)
            return (
              <g key={plant.id} fill={crownColour(plant)} className="transition-all duration-700 motion-reduce:transition-none">
                <circle cx={at[0]} cy={at[1]} r={radius} fillOpacity="0.55" stroke={crownColour(plant)} strokeWidth="1.2" strokeOpacity="0.9" className="transition-all duration-700 motion-reduce:transition-none" />
                <circle cx={at[0] - radius * 0.18} cy={at[1] - radius * 0.18} r={radius * 0.55} fillOpacity="0.35" className="transition-all duration-700 motion-reduce:transition-none" />
              </g>
            )
          })}
          {plan.shapes.filter((s) => s.group === 'line' || s.group === 'wall').map((shape) => (
            <path key={shape.id} d={pathOf(shape.geometry, frame)} fill="none" stroke={WASH[shape.group]} strokeWidth={shape.group === 'line' ? 2 : 3} strokeDasharray={shape.group === 'line' ? '10 7' : undefined} />
          ))}
          <g stroke="currentColor" className="text-loam-700" strokeWidth="2" strokeLinecap="round" fill="none">
            <path d={`M24 ${frame.height - 24} h${bar * frame.metre} m0 -5 v10 m${-bar * frame.metre} -10 v10`} />
            <path d={`M${frame.width - 30} 62 v-34 m-7 9 l7 -9 l7 9`} />
          </g>
        </svg>
        <span className="pointer-events-none absolute right-[3.6%] top-16 translate-x-1/2 text-sm font-semibold text-loam-700 max-sm:top-9" aria-hidden>{t('diagnosis.plan.north')}</span>
        <span className="pointer-events-none absolute -translate-y-1/2 pl-2 text-sm text-loam-700"
          style={{ left: `${((24 + bar * frame.metre) / frame.width) * 100}%`, top: `${((frame.height - 24) / frame.height) * 100}%` }}>{bar} m</span>
        {marks.map(({ remark, spot }) => (
          <NumberPin key={remark.key} number={remark.number} tone={remark.seen ? 'leaf' : remark.now ? 'prune' : 'humus'}
            label={t('diagnosis.plan.mark', { number: remark.number, title: remark.title })} pressed={selected === remark.key}
            onClick={() => onSelect(remark.key)}
            className={clsx('absolute -translate-x-1/2 -translate-y-1/2 before:absolute before:-inset-2', selected === remark.key && 'scale-125')}
            style={{ left: `${(spot[0] / frame.width) * 100}%`, top: `${(spot[1] / frame.height) * 100}%` }} />
        ))}
      </div>
      <figcaption className="space-y-2 border-t border-loam-100 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="font-hand text-2xl leading-none text-prune-700">{name}</span>
          {plan.moments.length > 1 && (
            <Segmented value={String(moment)} label={t('diagnosis.plan.moment')} className="max-sm:w-full"
              options={plan.moments.map((m) => ({ value: String(m), label: momentLabel(m) }))}
              onChange={(value) => onMoment(value === 'today' ? 'today' : Number(value))} />
          )}
        </div>
        {beds.map((bed) => (
          <p key={bed.id} className="text-sm text-loam-700" aria-live="polite">
            {t('diagnosis.plan.sun', { name: bed.name, hours: bed.hours[hoursKey(moment)].toLocaleString(localeTag()) })}
          </p>
        ))}
      </figcaption>
    </figure>
  )
}
