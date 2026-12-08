/**
 * The deliverable's garden calendar as an iCalendar file (« Ajouter à mon
 * agenda »): one all-day event a year at the start of each run of months
 * (« Récolter l'abricotier, de juillet à août »), so the client's phone
 * reminds them every year. Made in the browser: nothing leaves the page.
 */

/** A run of consecutive months (1–12), December running into January. */
export type MonthRun = { start: number; end: number }

/** [6, 7, 8, 11] → June–August, November; [12, 1, 2] → one run, December–February. */
export function monthRuns(months: number[]): MonthRun[] {
  const set = new Set(months.filter((m) => m >= 1 && m <= 12))
  if (set.size === 0) return []
  if (set.size === 12) return [{ start: 1, end: 12 }]
  const runs: MonthRun[] = []
  for (let m = 1; m <= 12; m++) {
    const previous = m === 1 ? 12 : m - 1
    if (!set.has(m) || set.has(previous)) continue
    let end = m
    while (set.has(end === 12 ? 1 : end + 1)) end = end === 12 ? 1 : end + 1
    runs.push({ start: m, end })
  }
  return runs
}

export type CalendarEvent = { uid: string; title: string; description?: string; month: number }

/** Escapes a text value (RFC 5545 §3.3.11). */
export function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Folds a content line at 75 octets, continuation lines starting with a space. */
export function foldLine(line: string): string {
  const bytes = new TextEncoder()
  if (bytes.encode(line).length <= 75) return line
  const parts: string[] = []
  let current = ''
  for (const char of line) {
    const limit = parts.length === 0 ? 75 : 74
    if (bytes.encode(current + char).length > limit) { parts.push(current); current = '' }
    current += char
  }
  parts.push(current)
  return parts.join('\r\n ')
}

const pad = (n: number) => String(n).padStart(2, '0')

/** The VCALENDAR text: each event on the first day of its month in `year`, every year after. */
export function icsCalendar(events: CalendarEvent[], { year, name, stamp }: { year: number; name: string; stamp: Date }): string {
  const dtstamp = `${stamp.getUTCFullYear()}${pad(stamp.getUTCMonth() + 1)}${pad(stamp.getUTCDate())}T${pad(stamp.getUTCHours())}${pad(stamp.getUTCMinutes())}${pad(stamp.getUTCSeconds())}Z`
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Semisto//Terranova//FR', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${escapeText(name)}`]
  for (const event of events) {
    const day = new Date(Date.UTC(year, event.month - 1, 1))
    const next = new Date(Date.UTC(year, event.month - 1, 2))
    const date = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${date(day)}`,
      `DTEND;VALUE=DATE:${date(next)}`,
      'RRULE:FREQ=YEARLY',
      `SUMMARY:${escapeText(event.title)}`,
      ...(event.description ? [`DESCRIPTION:${escapeText(event.description)}`] : []),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/** Hands the file to the browser as a download (the phone offers to add it to the agenda). */
export function downloadIcs(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
