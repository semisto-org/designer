import { localeTag } from '@/lib/locale'

const time = new Intl.DateTimeFormat(localeTag(), { hour: '2-digit', minute: '2-digit' })
const weekday = new Intl.DateTimeFormat(localeTag(), { weekday: 'long' })
const day = new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short' })

/** « 9:31 » today, « mardi » this week, « 3 déc. » before: the last message in a list. */
export function shortWhen(iso: string, now = new Date()): string {
  const at = new Date(iso)
  if (at.toDateString() === now.toDateString()) return time.format(at)
  const days = (now.getTime() - at.getTime()) / 86_400_000
  return days < 6 ? weekday.format(at) : day.format(at)
}

/** « 12 janv. », for a task's date (a plain day, no time zone). */
export const shortDay = (date: string) => day.format(new Date(`${date}T12:00:00`))
