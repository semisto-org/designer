import clsx from 'clsx'

/** The outline of a sound: one bar per stretch, what was heard (`played`, 0 to 1) in full colour. */
export function VoiceBars({ peaks, played, className }: { peaks: number[]; played: number; className?: string }) {
  return (
    <span aria-hidden className={clsx('flex h-8', className)}>
      {peaks.map((peak, i) => (
        // The gap is a share of the bar's place, so a narrow bubble holds them all.
        <span key={i} className="flex min-w-0 flex-1 items-center justify-center">
          <span
            className={clsx('w-3/5 min-w-px rounded-full', (i + 0.5) / peaks.length <= played ? 'bg-prune-600' : 'bg-prune-200')}
            style={{ height: `${Math.max(10, peak)}%` }}
          />
        </span>
      ))}
    </span>
  )
}
