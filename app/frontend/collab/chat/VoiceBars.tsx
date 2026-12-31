import clsx from 'clsx'

/** The outline of a sound: one bar per stretch, what was heard (`played`, 0 to 1) in full colour. */
export function VoiceBars({ peaks, played, className }: { peaks: number[]; played: number; className?: string }) {
  return (
    <span aria-hidden className={clsx('flex h-8', className)}>
      {peaks.map((peak, i) => (
        // Bars of a fixed width, so all look alike; a narrow bubble only tightens them.
        <span key={i} className="flex min-w-0 flex-1 items-center justify-center">
          <span
            className={clsx('w-0.5 rounded-full sm:w-[3px] transition-colors duration-200', (i + 0.5) / peaks.length <= played ? 'bg-loam-900' : 'bg-loam-900/30')}
            style={{ height: `${Math.max(12, peak)}%` }}
          />
        </span>
      ))}
    </span>
  )
}
