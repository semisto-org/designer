import clsx from 'clsx'
import { forwardRef, type ButtonHTMLAttributes } from 'react'

/**
 * A button that is a picture or an object of the page itself (a slot of the
 * studio's crate, the sun, a year on the stem): it brings the focus ring and
 * the press, its look comes from whoever draws it.
 */
export const PlainButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function PlainButton({ className, type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={clsx(
          'transition active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-prune-600',
          'disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none motion-reduce:active:scale-100',
          className,
        )}
        {...rest}
      />
    )
  },
)
