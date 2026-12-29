import { useId } from 'react'
import { t } from '@/lib/i18n'
import type { Stands } from './seen.ts'
import type { Staking } from './types.ts'
import { levelText } from './words.ts'

const [W, H, LEFT, RIGHT, TOP, BOTTOM] = [344, 114, 14, 14, 20, 34]

/**
 * The stakes seen from the side: the ground as the relief sees it, in a wash
 * as wide as what it does not know, and the level of the first stake as a
 * taut string. Where the string runs inside the wash, only the hose can say.
 */
export function LevelStrip({ staking, chosen, measured }: { staking: Staking; chosen: number; /** What was read outside, by rank. */ measured: ReadonlyArray<Stands | null> }) {
  const soft = useId()
  const stakes = staking.stakes
  const known = stakes.filter((s) => s.level != null)
  if (known.length < 2 || !staking.tolerance) return null
  const doubt = staking.tolerance.m
  const levels = [...known.map((s) => s.level!), ...measured.flatMap((one) => (one ? [one.m] : [])), 0]
  const [low, high] = [Math.min(...levels) - doubt * 1.35, Math.max(...levels) + doubt * 1.35]
  const long = stakes[stakes.length - 1].along || 1
  const x = (along: number) => LEFT + (along / long) * (W - LEFT - RIGHT)
  const y = (level: number) => TOP + ((high - level) / (high - low)) * (H - TOP - BOTTOM)
  const line = known.map((s) => `${x(s.along).toFixed(1)} ${y(s.level!).toFixed(1)}`).join(' L')
  const wide = Math.max(3, y(0) - y(doubt * 2))
  const now = stakes[chosen]
  // Where the ground clearly rises or falls, its highest and lowest stakes say by how much.
  const ends = known.length > 2 && Math.max(...known.map((s) => s.level!)) - Math.min(...known.map((s) => s.level!)) > doubt * 2
    ? [known.reduce((m, s) => (s.level! > m.level! ? s : m)), known.reduce((m, s) => (s.level! < m.level! ? s : m))].filter((s) => s !== now && (!now || Math.abs(x(s.along) - x(now.along)) > 46))
    : []
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t('field_day.stakes.strip', { cm: Math.round(doubt * 100) })}>
        <defs><filter id={soft} filterUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}><feGaussianBlur stdDeviation="3" /></filter></defs>
        <path d={`M${line}`} className="stroke-humus-400" strokeOpacity="0.38" strokeWidth={wide} fill="none" strokeLinejoin="round" filter={`url(#${soft})`} />
        <path d={`M${x(0)} ${y(0)} H${W - RIGHT}`} className="stroke-prune-600" strokeWidth="1.3" strokeDasharray="5 4" />
        <path d={`M${line}`} className="stroke-humus-700" strokeWidth="2" fill="none" strokeLinejoin="round" strokeLinecap="round" />
        {stakes.map((s, i) => {
          if (s.level == null) return null
          const on = i === chosen
          const seen = measured[i]?.m
          return (
            <g key={s.n}>
              <path d={`M${x(s.along)} ${y(s.level) + 5} V${y(s.level) - 11}`} className={on ? 'stroke-loam-950' : 'stroke-loam-500'} strokeWidth={on ? 3 : 1.6} strokeLinecap="round" />
              {seen != null && <circle cx={x(s.along)} cy={y(seen)} r="4.5" className="fill-leaf-600 stroke-paper" strokeWidth="1.5" />}
              {(stakes.length <= 14 || on || i % 2 === 0) && <text x={x(s.along)} y={H - 5} textAnchor="middle" className={on ? 'fill-loam-950 font-hand font-bold' : 'fill-loam-600 font-hand font-semibold'} fontSize={on ? 21 : 16}>{s.n}</text>}
            </g>
          )
        })}
        {ends.map((s) => <text key={s.n} x={Math.min(W - 26, Math.max(26, x(s.along)))} y={s.level! > (known[0].level ?? 0) ? Math.max(13, y(s.level!) - 15) : y(s.level!) + 17} textAnchor="middle" className="fill-humus-800 stroke-paper font-hand font-bold" strokeWidth="4" paintOrder="stroke" fontSize="16">{levelText(s.level!)}</text>)}
        {now?.level != null && <text x={Math.min(W - 34, Math.max(30, x(now.along)))} y={Math.max(15, y(now.level) - 16)} textAnchor="middle" className="fill-loam-950 stroke-paper font-hand font-bold" strokeWidth="4" paintOrder="stroke" fontSize="19">{levelText(measured[chosen]?.m ?? now.level)}</text>}
      </svg>
      <figcaption className="text-sm leading-snug text-loam-700">{t(staking.tolerance.stated ? 'field_day.stakes.doubt_band' : 'field_day.stakes.doubt_guess', { cm: Math.round(doubt * 100) })}</figcaption>
    </figure>
  )
}
