import clsx from 'clsx'
import { useLayoutEffect, useRef, type ComponentProps, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { keepCaret } from '@/collab/caret'

export const inputClass =
  'block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-loam-900 ring-1 ring-inset ring-loam-900/20 ' +
  'placeholder:text-loam-400 focus:ring-2 focus:ring-inset focus:ring-prune-600'

export function Field({ label, error, hint, children, className }: {
  label?: ReactNode; error?: string | string[]; hint?: ReactNode; children: ReactNode; className?: string
}) {
  const message = Array.isArray(error) ? error[0] : error
  return (
    <label className={clsx('block space-y-1', className)}>
      {label && <span className="block text-sm font-medium text-loam-700">{label}</span>}
      {children}
      {hint && !message && <span className="block text-sm text-loam-500">{hint}</span>}
      {message && <span className="block text-sm text-clay-600">{message}</span>}
    </label>
  )
}

export function Input(props: ComponentProps<'input'>) {
  return <input {...props} className={clsx(inputClass, props.className)} />
}

/**
 * A text area. When its text changes while one is typing in it (a
 * teammate's words merged in), the caret stays where it was in one's own
 * sentence instead of jumping to the end.
 */
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const box = useRef<HTMLTextAreaElement>(null)
  const seen = useRef<{ value: string; start: number; end: number } | null>(null)
  const note = () => {
    const el = box.current
    if (el) seen.current = { value: el.value, start: el.selectionStart, end: el.selectionEnd }
  }
  useLayoutEffect(() => {
    const el = box.current
    const before = seen.current
    if (!el || !before || document.activeElement !== el || el.value === before.value) return
    el.setSelectionRange(keepCaret(before.value, el.value, before.start), keepCaret(before.value, el.value, before.end))
    note()
  }, [props.value])
  return (
    <textarea {...props} ref={box} className={clsx(inputClass, props.className)}
      onSelect={(e) => { note(); props.onSelect?.(e) }}
      onInput={(e) => { note(); props.onInput?.(e) }} />
  )
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={clsx(inputClass, 'pr-8', props.className)} />
}
