// The small pieces the tabs of the 3D view's panel share.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import type { Ramp } from '../colors.ts'
import { rampGradient } from '../ui.tsx'

export function PanelTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={clsx('font-sans! text-sm! font-semibold! text-loam-700', className)}>{children}</h3>
}

/** The question a tab opens on, in the notebook's hand. */
export function PanelQuestion({ children }: { children: ReactNode }) {
  return <h3 className="font-serif text-2xl leading-tight text-loam-900">{children}</h3>
}

export function GradientLegend({ stops, left, right }: { stops: Ramp; left: ReactNode; right: ReactNode }) {
  return (
    <div>
      <div className="h-2.5 rounded-full" style={{ background: rampGradient(stops) }} aria-hidden />
      <div className="mt-1 flex justify-between gap-2 text-sm text-loam-700"><span>{left}</span><span>{right}</span></div>
    </div>
  )
}

export function Range({ label, valueText, className, ...input }: {
  label: string
  valueText?: string
  id?: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
  className?: string
}) {
  return (
    <input
      type="range" {...input} aria-label={label} aria-valuetext={valueText}
      onChange={(event) => input.onChange(Number(event.target.value))}
      className={clsx('h-8 w-full cursor-pointer accent-prune-600', className)}
    />
  )
}

export function PanelRange({ label, display, ...input }: { label: string; display: string } & Omit<Parameters<typeof Range>[0], 'label' | 'valueText' | 'className'>) {
  return (
    <div className="pt-1.5">
      <div className="flex justify-between gap-2 text-sm font-semibold text-loam-700"><span>{label}</span><span className="tabular-nums">{display}</span></div>
      <Range label={label} valueText={display} {...input} />
    </div>
  )
}

/** The time a tab shows, large, with the day it belongs to. */
export function BigTime({ time, children }: { time: string; children?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="font-serif text-2xl leading-tight tabular-nums text-loam-900">{time}</span>
      {children && <span className="text-sm text-loam-600">{children}</span>}
    </div>
  )
}
