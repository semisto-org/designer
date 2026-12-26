import type { Position } from 'geojson'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { formatNumber, localeTag, t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import { SECTION_COLORS as C } from '@/map/section/colors'
import { distanceTicks } from '@/map/section/section'
import { lineProfile, profilePath, profileScale, profileSlopes, sampleAt } from './profile'
import { showProfilePoint } from './style'
import { useMapGround } from './useMapGround'

/** The drawing is lower while the line is being drawn: the map keeps its room. */
const HEIGHTS = { drawing: 96, done: 128, phone: 108 }
/** Under this, the ground reads as flat: what matters is where the water stays. */
const FLAT_PCT = 3
/** The steepest stretch is worth pointing at when it stands out from the mean slope by this much. */
const STANDS_OUT = 1.3

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits
const metres = (n: number, digits = 1) => t('drawing.measure.profile.metres', { value: round(n, digits).toLocaleString(localeTag(), { maximumFractionDigits: digits }) })
const percent = (n: number) => t('drawing.measure.profile.percent', { value: formatNumber(round(Math.abs(n), Math.abs(n) < 10 ? 1 : 0)) })
const signed = (n: number, digits = 1) => `${round(n, digits) > 0 ? '+' : round(n, digits) < 0 ? '−' : ''}${metres(Math.abs(n), digits)}`

/**
 * The elevation profile under a measured distance: the ground as it is and,
 * in « Projet » mode, the ground once the works are dug. Run a finger (or the
 * arrow keys) along it and the same spot shows on the map, with its altitude.
 * `done`: the line is finished, time to give the slopes and say what to go
 * and look at; `onDrawn` then runs once the card has its final height.
 */
export default function MeasureProfile({ line, done, onDrawn }: { line: Position[]; done: boolean; onDrawn?: () => void }) {
  const editor = useEditor()
  const map = editor.instance
  const { status, ground } = useMapGround()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(400)
  const [at, setAt] = useState<number | null>(null)

  const profile = useMemo(() => (ground ? lineProfile(ground.meta, line, ground.ground, ground.project) : null), [ground, line])
  const slopes = useMemo(() => (profile ? profileSlopes(profile.samples) : null), [profile])
  const height = !done ? HEIGHTS.drawing : width < 360 ? HEIGHTS.phone : HEIGHTS.done
  const top = 24
  const bottom = height - 24
  const scale = profile && profileScale(profile, { left: 4, right: width - 4, top, bottom })
  const spot = profile && at != null ? sampleAt(profile, Math.min(at, profile.lengthM)) : null

  const ready = scale != null
  useEffect(() => {
    if (!box.current) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(220, Math.round(entry.contentRect.width))))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [ready])

  const drawn = useRef(onDrawn)
  drawn.current = onDrawn
  useEffect(() => {
    if (done && ready) drawn.current?.()
  }, [done, ready])

  const label = spot?.z == null ? '' : metres(spot.project ?? spot.z)
  useEffect(() => {
    showProfilePoint(map, spot?.at ?? null, label)
  }, [map, spot, label])
  useEffect(() => () => showProfilePoint(map, null), [map])

  if (status === 'loading') return <p className="mt-2 text-sm text-loam-500">{t('drawing.measure.profile.loading')}</p>
  if (status === 'failed') return <p className="mt-2 text-sm text-loam-600">{t('drawing.measure.profile.failed')}</p>
  if (status === 'none') {
    // Only an editor can import the relief: a reader is not told of what they cannot do.
    if (!editor.canEdit) return null
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-loam-600">
        <p className="min-w-0 flex-1">{t('drawing.measure.profile.no_relief')}</p>
        <Button size="sm" variant="secondary" onClick={() => editor.openPanel('relief')}>{t('drawing.measure.profile.open_relief')}</Button>
      </div>
    )
  }
  if (!profile) return null
  if (!scale || !slopes) return <p className="mt-2 text-sm text-loam-600">{t('drawing.measure.profile.outside')}</p>

  const { steepest } = slopes
  const stretched = scale.exaggeration > 1.15
  const steep = Math.abs(steepest.pct) >= FLAT_PCT
  const standsOut = steep && Math.abs(steepest.pct) >= Math.abs(slopes.meanPct) * STANDS_OUT
  const groundLine = profilePath(profile.samples, scale, 'z')
  const steepLine = profilePath(profile.samples.filter((s) => s.d >= steepest.from - 1e-6 && s.d <= steepest.to + 1e-6), scale, 'z')
  const known = profile.samples.filter((s) => s.z != null)
  const soil = `M${scale.x(known[0].d).toFixed(1)} ${bottom} ${profilePath(known, scale, 'z').replace('M', 'L')} L${scale.x(known[known.length - 1].d).toFixed(1)} ${bottom} Z`

  const read = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * width
    setAt(Math.max(0, Math.min(profile.lengthM, ((x - 4) / (width - 8)) * profile.lengthM)))
  }
  const step = (event: KeyboardEvent<SVGSVGElement>) => {
    const move = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
    if (!move) return
    // The arrows also pan the map and nudge a selection: here they walk along the line.
    event.preventDefault()
    event.stopPropagation()
    setAt(Math.max(0, Math.min(profile.lengthM, (at ?? 0) + (move * profile.lengthM) / 40)))
  }
  const says = (sample: typeof spot) => (sample?.z == null
    ? t('drawing.measure.profile.off_relief')
    : [
        t('drawing.measure.profile.spot', { distance: metres(sample.d), altitude: metres(sample.z) }),
        sample.project != null && Math.abs(sample.project - sample.z) >= 0.01 ? t('drawing.measure.profile.spot_project', { change: signed(sample.project - sample.z, 2) }) : null,
      ].filter(Boolean).join(' · '))

  return (
    <div ref={box} className="min-w-0">
      <svg
        viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="slider" tabIndex={0}
        aria-label={t('drawing.measure.profile.title')} aria-valuemin={0} aria-valuemax={round(profile.lengthM, 0)} aria-valuenow={round(spot?.d ?? 0, 0)}
        aria-valuetext={says(spot ?? profile.samples[0])}
        className="block max-w-full cursor-crosshair touch-none select-none rounded-lg [&:focus:not(:focus-visible)]:outline-none focus-visible:outline-2 focus-visible:outline-prune-600"
        onPointerDown={read} onPointerMove={read} onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)} onKeyDown={step} onBlur={() => setAt(null)}
      >
        <rect width={width} height={height} rx={8} fill={C.paper} />
        <path d={soil} fill={C.soil} opacity={0.55} />
        <path d={groundLine} fill="none" stroke={C.ground} strokeWidth={2} strokeLinejoin="round" />
        {standsOut && <path d={steepLine} fill="none" stroke={C.access} strokeWidth={5} strokeLinecap="round" opacity={0.75} />}
        {profile.change && <path d={profilePath(profile.samples, scale, 'project')} fill="none" stroke={C.line} strokeWidth={2} strokeLinejoin="round" />}

        <g fontSize={12} fill={C.soft}>
          <text x={8} y={16}>{spot ? says(spot) : t('drawing.measure.profile.from', { altitude: metres(slopes.startM) })}</text>
          {!spot && <text x={width - 8} y={16} textAnchor="end">{t('drawing.measure.profile.to', { altitude: metres(slopes.endM) })}</text>}
          {distanceTicks(profile.lengthM, 4).slice(1).filter((d) => scale.x(d) < width - (stretched ? 120 : 20)).map((d) => (
            <g key={d}>
              <line x1={scale.x(d)} x2={scale.x(d)} y1={bottom} y2={bottom + 5} stroke={C.faint} />
              <text x={scale.x(d)} y={bottom + 17} textAnchor="middle">{metres(d)}</text>
            </g>
          ))}
          {stretched && <text x={width - 8} y={bottom + 17} textAnchor="end" fill={C.faint}>{t('drawing.measure.profile.exaggeration', { factor: formatNumber(round(scale.exaggeration, 1)) })}</text>}
        </g>
        {spot && (
          <g>
            <line x1={scale.x(spot.d)} x2={scale.x(spot.d)} y1={top} y2={bottom} stroke={C.ink} strokeDasharray="3 3" />
            {spot.z != null && <circle cx={scale.x(spot.d)} cy={scale.y(spot.project ?? spot.z)} r={5} fill={C.access} stroke={C.paper} strokeWidth={2} />}
          </g>
        )}
      </svg>

      {done && (
        <dl className="mt-2 grid grid-cols-3 gap-2 text-sm" aria-live="polite">
          {([
            ['rise', signed(slopes.riseM)],
            ['mean', percent(slopes.meanPct)],
            ['steepest', percent(steepest.pct)],
          ] as const).map(([key, value]) => (
            <div key={key}>
              <dt className="text-loam-500">{t(`drawing.measure.profile.${key}`)}</dt>
              <dd className="font-semibold tabular-nums text-loam-900">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {done && profile.change && (
        <p className="mt-2 text-sm text-prune-700">
          {t('drawing.measure.profile.project', { lowest: signed(profile.change.lowest, 2), highest: signed(profile.change.highest, 2) })}
        </p>
      )}
      {done && (
        <p className="mt-2 text-sm text-loam-700">
          {standsOut
            ? t('drawing.measure.profile.walk_steep', { slope: percent(steepest.pct), distance: metres(steepest.from, 0) })
            : t(steep ? 'drawing.measure.profile.walk_even' : 'drawing.measure.profile.walk_flat')}
        </p>
      )}
    </div>
  )
}
