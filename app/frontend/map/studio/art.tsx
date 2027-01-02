import clsx from 'clsx'
import type { CSSProperties } from 'react'
import atlasUrl from '@/components/site/timelapse/paint/atlas.webp'
import smallUrl from '@/components/site/timelapse/paint/small.webp'
import { SMALL_SPRITE, SMALL_SPRITES, SPRITE, SPRITES, spriteRect, type SpriteKey } from '@/components/site/timelapse/paint'

const COLS = { big: 5, small: 8 }

/** One watercolour of the time-lapse's atlases, `size` px wide. */
export function Sprite({ name, size, className, style }: { name: SpriteKey; size: number; className?: string; style?: CSSProperties }) {
  const rect = spriteRect(name)
  const side = rect.small ? SMALL_SPRITE : SPRITE
  const cols = rect.small ? COLS.small : COLS.big
  const rows = Math.ceil((rect.small ? SMALL_SPRITES : SPRITES).length / cols)
  const k = size / side
  return (
    <span
      aria-hidden
      className={clsx('block shrink-0 bg-no-repeat', className)}
      style={{
        width: size, height: size,
        backgroundImage: `url(${rect.small ? smallUrl : atlasUrl})`,
        backgroundSize: `${cols * side * k}px ${rows * side * k}px`,
        backgroundPosition: `${-rect.x * k}px ${-rect.y * k}px`,
        ...style,
      }}
    />
  )
}

/** The filters that make a line look drawn by hand and a shape look washed; once per page. */
export function PencilFilters() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <defs>
        <filter id="studio-rough" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence baseFrequency=".035" numOctaves="2" seed="4" />
          <feDisplacementMap in="SourceGraphic" scale="4" />
        </filter>
        <filter id="studio-wash" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence baseFrequency=".05" numOctaves="3" seed="2" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="9" result="d" />
          <feGaussianBlur in="d" stdDeviation=".9" />
        </filter>
      </defs>
    </svg>
  )
}

export function Stones({ size = 76 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 80 64" aria-hidden className="studio-stones">
      <g filter="url(#studio-rough)">
        <ellipse cx="14" cy="52" rx="11" ry="8" /><ellipse cx="30" cy="38" rx="11" ry="8" />
        <ellipse cx="48" cy="28" rx="11" ry="8" /><ellipse cx="66" cy="13" rx="11" ry="8" />
      </g>
    </svg>
  )
}

export function Fire({ size = 76 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 78 78" aria-hidden className="studio-fire">
      <g filter="url(#studio-rough)">
        <circle cx="39" cy="39" r="17" className="ash" /><circle cx="39" cy="39" r="11" className="flame" /><circle cx="40" cy="38" r="5.5" className="heart" />
        <g className="stone">
          {Array.from({ length: 8 }, (_, i) => <circle key={i} cx={39 + 18 * Math.cos((i * Math.PI) / 4)} cy={39 + 18 * Math.sin((i * Math.PI) / 4)} r="6" />)}
        </g>
        <g className="log">
          <rect x="31" y="2" width="17" height="8" rx="3" /><rect x="29" y="68" width="17" height="8" rx="3" />
          <rect x="2" y="31" width="8" height="17" rx="3" /><rect x="68" y="30" width="8" height="17" rx="3" />
        </g>
      </g>
    </svg>
  )
}

export function Slip({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 66 66" aria-hidden className="studio-slip">
      <g transform="rotate(-6 33 33)">
        <rect x="9" y="9" width="48" height="48" rx="2" className="sheet" />
        <g className="ink" filter="url(#studio-rough)"><path d="M17 23h30M17 33h32M17 43h18" /></g>
      </g>
    </svg>
  )
}

export function Cloud({ raining, width = 84 }: { raining: boolean; width?: number }) {
  return (
    <svg width={width} height={(width * 72) / 84} viewBox="0 0 84 72" aria-hidden className="studio-cloud overflow-visible" data-raining={raining || undefined}>
      <g filter="url(#studio-wash)" className="under"><ellipse cx="42" cy="34" rx="36" ry="15" /><circle cx="32" cy="23" r="15" /><circle cx="51" cy="20" r="18" /></g>
      <g filter="url(#studio-wash)" className="over"><ellipse cx="38" cy="28" rx="24" ry="9" /><circle cx="50" cy="16" r="10" /></g>
      <path className="drops" d="M26 54v7M42 56v7M58 54v7" />
    </svg>
  )
}
