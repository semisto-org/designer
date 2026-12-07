import clsx from 'clsx'
import { forwardRef, type ButtonHTMLAttributes } from 'react'

const tones = {
  humus: 'bg-humus-500 text-white hover:bg-humus-600',
  prune: 'bg-prune-700 text-white hover:bg-prune-800',
  leaf: 'bg-leaf-600 text-white hover:bg-leaf-700',
} as const

/**
 * A small round numbered marker pinned on a picture or a page (the notes
 * of a PDF): the number is what the eye finds, `label` what a screen reader
 * hears.
 */
export const NumberPin = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string
  number: number | string
  tone?: keyof typeof tones
  pressed?: boolean
}>(function NumberPin({ label, number, tone = 'humus', pressed, className, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={clsx(
        'inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-sm font-semibold shadow-md ring-2 ring-white transition-colors duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600',
        tones[tone],
        className,
      )}
      {...rest}
    >
      <span aria-hidden>{number}</span>
    </button>
  )
})
