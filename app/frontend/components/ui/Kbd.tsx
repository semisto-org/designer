import clsx from 'clsx'

/** The key that does the same as the button it sits in. Only where there is a keyboard. */
export function Kbd({ children, onDark, always, className }: { children: string; onDark?: boolean; /** In a list of shortcuts. */ always?: boolean; className?: string }) {
  return (
    <kbd
      aria-hidden={!always}
      className={clsx(
        'h-6 min-w-6 shrink-0 place-items-center rounded-md border border-b-2 px-1.5 font-sans text-sm font-medium leading-none',
        always ? 'inline-grid' : 'hidden sm:[@media(pointer:fine)]:inline-grid',
        onDark ? 'border-white/40 bg-white/15 text-white' : 'border-loam-300 bg-white text-loam-500',
        className,
      )}
    >
      {children}
    </kbd>
  )
}
