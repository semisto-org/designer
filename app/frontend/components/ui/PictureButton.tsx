import clsx from 'clsx'
import type { ReactNode } from 'react'

/** A choice made by looking: a picture with its name at the foot, ringed when chosen. */
export function PictureButton({ label, title, picture, pixelated, pressed, onClick }: {
  label: ReactNode
  title?: string
  /** An image address; without one, the plain paper of the notebook. */
  picture?: string | null
  pixelated?: boolean
  pressed: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={pressed}
      onClick={onClick}
      className={clsx(
        'relative h-14 overflow-hidden rounded-xl bg-loam-300 transition-shadow duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-prune-600',
        pressed ? 'ring-3 ring-prune-600 ring-offset-2 ring-offset-paper' : 'ring-1 ring-loam-900/10 hover:ring-loam-900/30',
      )}
    >
      {picture && <img src={picture} alt="" draggable={false} className={clsx('absolute inset-0 h-full w-full object-cover', pixelated && '[image-rendering:pixelated]')} />}
      <span className={clsx('absolute inset-x-0 bottom-0 truncate px-0.5 text-center text-sm font-semibold tracking-tight leading-6 text-white', pressed ? 'bg-prune-600' : 'bg-loam-900/65')}>{label}</span>
    </button>
  )
}
