import clsx from 'clsx'

/**
 * Two or three exclusive choices side by side, the chosen one raised like
 * a slip of paper (« Facturable » / « Pas facturable »). A radio group for
 * assistive technology. `solid`: the chosen one is filled with plum, and the
 * labels sit tighter (the panel of the 3D view).
 */
export function Segmented<T extends string>({ value, options, onChange, label, solid, className }: {
  value: T
  options: { value: T; label: string; tone?: 'leaf' | 'humus' }[]
  onChange: (value: T) => void
  label: string
  solid?: boolean
  className?: string
}) {
  return (
    <div className={clsx('inline-grid grid-flow-col auto-cols-fr gap-1 rounded-full bg-loam-100 p-1', className)} role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={clsx(
              'rounded-full py-1.5 text-sm transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600',
              solid ? 'min-h-9 whitespace-nowrap px-1.5 font-medium' : 'px-3.5',
              on ? (solid ? 'bg-prune-600 text-white' : 'bg-white font-medium shadow-sm ring-1 ring-loam-900/5') : 'text-loam-600 hover:text-loam-900',
              on && !solid && (o.tone === 'humus' ? 'text-humus-800' : o.tone === 'leaf' ? 'text-leaf-800' : 'text-loam-900'),
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
