// The edge seen from the side, as one would sketch it in a notebook: the six
// layers from the low ones in the light to the tree, each at its height the
// year shown; what is missing in dashes. One touches a layer to fill it.

import clsx from 'clsx'
import type { ReactNode } from 'react'
import { RowButton } from '@/components/ui/RowButton'
import { t } from '@/lib/i18n'
import type { Guild, Role } from './guild.ts'

/** From the open ground to the foot of the wood. */
const ORDER: readonly Role[] = ['ground', 'herb', 'shrub', 'nitrogen', 'tree', 'climber']
/** What a missing one would reach (m), to sketch it. */
const LIKELY: Record<Role, number> = { ground: 0.3, herb: 0.9, shrub: 1.6, nitrogen: 2.4, tree: 5, climber: 3 }
const [WIDE, HIGH, FLOOR] = [58, 104, 80]
/** The tallest thing drawn takes this much of the page (px). */
const TOP = 66

export function Section({ guild, year, active, onPick, describe }: { guild: Guild; year: number; active: Role | null; onPick: (role: Role) => void; describe: (role: Role) => string }) {
  const tallest = Math.max(4, ...ORDER.map((role) => Math.max(...(guild.layers[role]?.height ?? [LIKELY[role]]))))
  const at = Math.min(30, Math.max(0, Math.round(year)))
  return (
    <div className="relative flex" role="group" aria-label={t('relief_guild.card.label')}>
      <svg viewBox={`0 0 ${WIDE * 6} ${HIGH}`} className="pointer-events-none absolute inset-x-0 top-0 w-full" aria-hidden>
        <path d={floor()} className="fill-humus-200/60 stroke-loam-800" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      {ORDER.map((role, i) => {
        const layer = guild.layers[role]
        const metres = layer ? layer.height[at] : LIKELY[role]
        return (
          <RowButton
            key={role} onClick={() => onPick(role)} aria-pressed={active === role} aria-label={describe(role)}
            className={clsx('relative flex! h-31 w-auto! flex-1 basis-0 flex-col items-center! justify-end gap-0! rounded-lg! p-0!', active === role && 'bg-leaf-100/70!')}
          >
            <svg viewBox={`0 0 ${WIDE} ${HIGH}`} className={clsx('absolute inset-x-0 top-0 w-full', layer ? 'text-leaf-600' : 'text-loam-700')} aria-hidden>
              <Shape role={role} high={Math.max(role === 'ground' ? 4 : 8, (metres / tallest) * TOP)} there={!!layer} />
            </svg>
            <span className={clsx('relative z-1 whitespace-nowrap font-hand text-[1.1875rem] font-semibold leading-5', i % 2 === 0 && 'mb-4', i === 0 && 'translate-x-1', i === ORDER.length - 1 && '-translate-x-1.5', layer ? 'text-loam-900' : 'text-loam-700', active === role && 'underline decoration-leaf-500 decoration-2 underline-offset-2')}>{t(`relief_guild.roles.${role}`)}</span>
          </RowButton>
        )
      })}
    </div>
  )
}

/** The ground, by hand: it is never quite level. */
const floor = () => `M2 ${FLOOR + 1}C40 ${FLOOR - 3} 82 ${FLOOR + 3} 128 ${FLOOR}S222 ${FLOOR - 3} 262 ${FLOOR + 1}S330 ${FLOOR + 2} ${WIDE * 6 - 2} ${FLOOR - 1}L${WIDE * 6 - 8} ${FLOOR + 9}C250 ${FLOOR + 13} 120 ${FLOOR + 8} 8 ${FLOOR + 10}Z`

/** One layer in watercolour, or in pencil while it is missing. */
function Shape({ role, high, there }: { role: Role; high: number; there: boolean }) {
  const x = WIDE / 2
  const top = FLOOR - high
  const wash = there ? { fill: 'currentColor', fillOpacity: 0.42, stroke: 'currentColor', strokeWidth: 1.7 } : { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeDasharray: '3 4' }
  const pencil = { fill: 'none', stroke: 'currentColor', strokeWidth: there ? 2.4 : 1.5, strokeLinecap: 'round' as const, ...(there ? {} : { strokeDasharray: '3 4' }) }
  const blob = (cy: number, rx: number, ry: number) => `M${x - rx} ${cy + ry * 0.2}C${x - rx * 1.1} ${cy - ry * 0.6} ${x - rx * 0.5} ${cy - ry * 1.05} ${x - rx * 0.05} ${cy - ry}C${x + rx * 0.6} ${cy - ry * 1.08} ${x + rx * 1.12} ${cy - ry * 0.45} ${x + rx} ${cy + ry * 0.25}C${x + rx * 0.9} ${cy + ry * 0.95} ${x + rx * 0.3} ${cy + ry * 1.02} ${x - rx * 0.2} ${cy + ry}C${x - rx * 0.7} ${cy + ry * 1.05} ${x - rx * 0.97} ${cy + ry * 0.8} ${x - rx} ${cy + ry * 0.2}Z`
  const drawn: Record<Role, ReactNode> = {
    tree: <><path d={`M${x} ${FLOOR}C${x + 1} ${FLOOR - high * 0.2} ${x - 1} ${FLOOR - high * 0.3} ${x} ${FLOOR - high * 0.45}`} {...pencil} /><path d={blob(top + high * 0.36, Math.min(26, 6 + high * 0.32), high * 0.36)} {...wash} /></>,
    nitrogen: <>
      <path d={blob(top + high * 0.45, Math.min(21, 5 + high * 0.45), high * 0.45)} {...wash} />
      <path d={`M${x} ${FLOOR}L${x} ${FLOOR - high * 0.3}`} {...pencil} />
      {/* The nodules of its roots: what feeds the soil. */}
      {[[-8, 6], [0, 9], [8, 5]].map(([dx, dy]) => <circle key={dx} cx={x + dx} cy={FLOOR + dy} r={2.6} className={there ? 'fill-humus-500' : 'fill-none stroke-loam-700'} strokeWidth="1.2" />)}
    </>,
    shrub: <><path d={blob(top + high * 0.45, Math.min(20, 6 + high * 0.55), high * 0.45)} {...wash} /><path d={`M${x - 4} ${FLOOR}L${x - 6} ${FLOOR - high * 0.4}M${x} ${FLOOR}L${x} ${FLOOR - high * 0.45}M${x + 4} ${FLOOR}L${x + 6} ${FLOOR - high * 0.4}`} {...pencil} /></>,
    herb: <path d={[-14, -7, 0, 7, 14].map((dx) => `M${x + dx * 0.35} ${FLOOR}Q${x + dx * 0.6} ${FLOOR - high * 0.7} ${x + dx} ${FLOOR - high * (1 - Math.abs(dx) * 0.022)}`).join('')} {...pencil} strokeWidth={there ? 3 : 1.5} />,
    ground: <path d={`M${x - 26} ${FLOOR}C${x - 24} ${top - 2} ${x - 16} ${top - 2} ${x - 14} ${FLOOR - 2}C${x - 12} ${top - 3} ${x - 3} ${top - 3} ${x - 1} ${FLOOR - 2}C${x + 1} ${top - 2} ${x + 9} ${top - 4} ${x + 12} ${FLOOR - 2}C${x + 14} ${top - 2} ${x + 23} ${top - 2} ${x + 26} ${FLOOR}Z`} {...wash} />,
    climber: <>
      <path d={`M${x + 16} ${FLOOR}L${x + 16} ${FLOOR - TOP * 0.82}L${x + 24} ${FLOOR - TOP * 0.82}L${x + 24} ${FLOOR}`} className="fill-loam-200 stroke-loam-700" strokeWidth="1.4" />
      <path d={`M${x + 4} ${FLOOR}C${x + 18} ${FLOOR - high * 0.25} ${x + 2} ${FLOOR - high * 0.5} ${x + 14} ${top}`} {...pencil} />
      {there && [0.3, 0.55, 0.8, 1].map((part, i) => <ellipse key={part} cx={x + (i % 2 ? 14 : 6)} cy={FLOOR - high * part} rx={6} ry={4.2} {...wash} />)}
    </>,
  }
  return drawn[role]
}

/** The soil from this year to the thirtieth: what leaves cover it, what stays bare. */
export function SoilStrip({ bare, from, year, label }: { bare: readonly number[]; from: number; year: number; label: string }) {
  const years = bare.slice(from)
  const step = 340 / Math.max(1, years.length)
  const at = Math.min(years.length - 1, Math.max(0, Math.round(year) - from))
  return (
    <svg viewBox="0 0 340 26" className="block w-full" role="img" aria-label={label}>
      {years.map((share, i) => (
        <g key={i}>
          <rect x={i * step + 0.6} y={8} width={step - 1.2} height={16} rx={1.5} className="fill-humus-200" />
          <rect x={i * step + 0.6} y={8} width={step - 1.2} height={16 * (1 - share)} rx={1.5} className={i === at ? 'fill-leaf-700' : 'fill-leaf-400'} />
        </g>
      ))}
      <path d={`M${at * step + step / 2 - 5} 0.5L${at * step + step / 2 + 5} 0.8L${at * step + step / 2} 6.6Z`} className="fill-loam-900" />
    </svg>
  )
}
