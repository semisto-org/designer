import clsx from 'clsx'
import { forwardRef, type ButtonHTMLAttributes } from 'react'

/**
 * A whole line of a list you can press to open or choose it (a sub-basin
 * in « Où agir d'abord », a work under it): left-aligned, as wide as its
 * list, with the text sizes of what it holds rather than a button's.
 */
export const RowButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function RowButton({ className, type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={clsx(
          'flex w-full min-w-0 items-start gap-3 rounded-xl text-left transition-colors duration-200 hover:bg-loam-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-prune-600',
          className,
        )}
        {...rest}
      />
    )
  },
)
