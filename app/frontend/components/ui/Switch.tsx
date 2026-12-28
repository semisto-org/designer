import type { ReactNode } from 'react'

/**
 * Something shown or hidden at once (« Voir le courant »): its name, a line
 * that says what it does, and the switch on the right. The whole line answers.
 */
export function Switch({ checked, onChange, label, hint, disabled }: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  hint?: ReactNode
  disabled?: boolean
}) {
  return (
    <label className={`flex min-h-11 items-center gap-3 py-1 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span className="min-w-0 flex-1 leading-snug text-loam-900">
        {label}
        {hint && <span className="block text-sm leading-snug text-loam-500">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span
        aria-hidden
        className="relative h-6 w-11 shrink-0 rounded-full bg-loam-400 transition-colors duration-200 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:duration-200 peer-checked:bg-prune-600 peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-prune-600 motion-reduce:after:transition-none"
      />
    </label>
  )
}
